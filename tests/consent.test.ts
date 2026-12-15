import test from "node:test";
import assert from "node:assert/strict";
import { CONSENT_KEY, DENIED, getConsent, initializeConsent, parseConsent, saveConsent, subscribeConsent } from "../client/src/lib/consent";
import { ADS_ID, GA_ID, loadAnalytics } from "../client/src/lib/load-analytics";
import { trackIntent } from "../client/src/lib/analytics";

test("consent is deny-by-default, versioned, strict and expires after 180 days", () => {
  const now = Date.now();
  const valid = { version: 1, savedAt: now, analytics: true, advertising: false, embeds: false };
  assert.deepEqual(parseConsent(JSON.stringify(valid), now), { ...DENIED, analytics: true });
  for (const value of [null, "invalid", "{}", JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, analytics: "true" }),
    JSON.stringify({ ...valid, embeds: undefined }),
    JSON.stringify({ ...valid, savedAt: now + 1 }),
    JSON.stringify({ ...valid, savedAt: now - 180 * 86400000 })]) {
    assert.equal(parseConsent(value, now), null);
  }
});

test("production tag is gated, respects partial choices, is idempotent, and stops on withdrawal", () => {
  const scripts: { id: string; src: string; async: boolean }[] = [];
  const cookies: string[] = [];
  const storage = new Map<string, string>();
  let reloads = 0;
  const fakeWindow = {
    location: { hostname: "localhost", pathname: "/", reload: () => { reloads++; } },
    localStorage: { getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); } },
    addEventListener() {},
    dataLayer: undefined as unknown[] | undefined,
    gtag: undefined as ((...args: unknown[]) => void) | undefined,
  };
  const fakeDocument = {
    get cookie() { return "_ga=legacy; _gcl_au=legacy; unrelated=keep"; },
    set cookie(value: string) { cookies.push(value); },
    getElementById: (id: string) => scripts.find(s => s.id === id),
    createElement: () => ({ id: "", src: "", async: false }),
    head: { appendChild: (s: typeof scripts[number]) => scripts.push(s) }
  };
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDocument });
  const calls = () => (fakeWindow.dataLayer ?? []).map(value => Array.from(value as ArrayLike<unknown>));
  let unsubscribe = () => {};
  try {
    initializeConsent();
    unsubscribe = subscribeConsent(loadAnalytics);
    assert.equal(getConsent(), null);
    loadAnalytics();
    assert.equal(scripts.length, 0);
    assert.ok(cookies.some(value => value.startsWith("_ga=")));
    assert.ok(cookies.some(value => value.startsWith("_gcl_au=")));
    assert.ok(!cookies.some(value => value.startsWith("unrelated=")));
    saveConsent({ ...DENIED, analytics: true });
    assert.equal(scripts.length, 0, "localhost never loads Google even with consent");
    fakeWindow.location.hostname = "www.deejoelb.com";
    loadAnalytics();
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].src, "https://www.googletagmanager.com/gtag/js?id=" + GA_ID);
    assert.deepEqual(calls()[0], ["consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
    assert.ok(calls().findIndex(c => c[1] === "update") < calls().findIndex(c => c[0] === "config"));
    assert.deepEqual(calls().filter(c => c[0] === "config").map(c => c[1]), [GA_ID]);
    trackIntent("contact_intent", "whatsapp");
    assert.deepEqual(calls().at(-1), ["event", "contact_intent", { method: "whatsapp", send_to: [GA_ID] }]);
    const workingTag = fakeWindow.gtag;
    fakeWindow.gtag = () => { throw new Error("blocked by browser"); };
    assert.doesNotThrow(() => trackIntent("contact_intent", "whatsapp"));
    fakeWindow.gtag = workingTag;
    saveConsent({ ...DENIED, analytics: true, advertising: true });
    loadAnalytics();
    assert.deepEqual(calls().filter(c => c[0] === "config").map(c => c[1]), [GA_ID, ADS_ID]);
    assert.equal(scripts.length, 1);
    trackIntent("contact_intent", "email");
    assert.deepEqual(calls().at(-1), ["event", "contact_intent", { method: "email", send_to: [GA_ID, ADS_ID] }]);
    trackIntent("music_open", "anghami_mix");
    assert.deepEqual(calls().at(-1), ["event", "music_open", { method: "anghami_mix", send_to: [GA_ID] }]);
    saveConsent(DENIED);
    assert.equal(reloads, 1);
    assert.deepEqual(parseConsent(storage.get(CONSENT_KEY) ?? null), DENIED);
    assert.equal(getConsent(), null);
    const count = calls().length;
    trackIntent("contact_intent", "whatsapp");
    assert.equal(calls().length, count);
    assert.deepEqual(calls().at(-1), ["consent", "update", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
  } finally {
    unsubscribe();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
