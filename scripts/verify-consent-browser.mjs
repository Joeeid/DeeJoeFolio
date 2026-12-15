// Offline browser regression against the actual prerendered production build.
// All requests (including the production hostname) are intercepted; no real
// vendor receives a page view, event, conversion, or personal data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../dist/public/", import.meta.url));
const origin = "https://www.deejoelb.com";
const GA = "G-6T2T1YX836";
const ADS = "AW-17872176537";
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ["--no-sandbox"],
});
const cases = [];

async function session({ host = origin, setup } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const requests = [];
  const errors = [];
  if (setup) await context.addInitScript(setup);
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === host) {
      const relative = decodeURIComponent(url.pathname).slice(1) + (url.pathname.endsWith("/") ? "index.html" : "");
      const file = resolve(root, relative);
      if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return route.abort();
      return route.fulfill({ path: file });
    }
    requests.push(url.href);
    if (url.hostname === "www.googletagmanager.com") return route.fulfill({ contentType: "application/javascript", body: "// Google tag stub" });
    if (url.hostname === "elfsightcdn.com") return route.fulfill({ contentType: "application/javascript", body: "document.querySelector('[class^=elfsight-app-]')?.insertAdjacentHTML('beforeend','<a href=\"https://www.google.com/maps/reviews\">Reviews</a>');" });
    if (url.hostname === "widget.anghami.com") return route.fulfill({ contentType: "text/html", body: "<html>Player stub</html>" });
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(host + "/");
  await page.getByRole("heading", { name: "Your privacy choices" }).waitFor();
  return { context, page, requests, errors, host };
}

const panel = page => page.locator(".consent-panel");
const commands = page => page.evaluate(() => (window.dataLayer ?? []).map(args => Array.from(args)));
async function scrollWidgets(page) {
  for (const selector of ["#music", "#reviews"]) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
  }
}
async function openSettings(page) { await page.getByRole("button", { name: "Privacy & cookie settings" }).click(); }
async function choose(page, text) { await panel(page).getByRole("button", { name: text, exact: true }).click(); }
async function checkChoice(page, name) { await panel(page).getByRole("checkbox", { name }).check(); }
async function contact(page) {
  // Invoke the actual React click handler but cancel navigation to WhatsApp.
  await page.locator('a[href="https://wa.me/96170121188"]').evaluate(el => {
    el.addEventListener("click", event => event.preventDefault(), { once: true });
    el.click();
  });
}
function configs(calls) { return calls.filter(c => c[0] === "config").map(c => c[1]); }
function events(calls) { return calls.filter(c => c[0] === "event"); }
function noVendors(s) { assert.deepEqual(s.requests, []); }
async function finish(s, name) {
  assert.deepEqual(s.errors, [], "No page errors");
  await s.context.close();
  cases.push(name);
}

try {
  {
    const s = await session();
    await scrollWidgets(s.page);
    assert.equal(await s.page.locator("iframe, #reviews-script, #google-analytics").count(), 0);
    await contact(s.page);
    noVendors(s);
    assert.deepEqual(await commands(s.page), []);
    await choose(s.page, "Reject all");
    await s.page.reload();
    await scrollWidgets(s.page);
    assert.equal(await panel(s.page).count(), 0);
    noVendors(s);
    await s.page.goto(origin + "/ar/");
    await scrollWidgets(s.page);
    assert.equal(await panel(s.page).count(), 0);
    assert.equal(await s.page.locator("html").getAttribute("lang"), "ar");
    noVendors(s);
    await finish(s, "fresh visit, reject, reload and Arabic navigation");
  }
  {
    const s = await session();
    await checkChoice(s.page, /Analytics/);
    await choose(s.page, "Save choices");
    await s.page.locator("#google-analytics").waitFor({ state: "attached" });
    await scrollWidgets(s.page);
    await contact(s.page);
    assert.deepEqual(configs(await commands(s.page)), [GA]);
    assert.deepEqual(events(await commands(s.page)).at(-1), ["event", "contact_intent", { method: "whatsapp_direct", send_to: [GA] }]);
    assert.equal(s.requests.length, 1);
    assert.ok(s.requests[0].includes(GA));
    await openSettings(s.page);
    await checkChoice(s.page, /Embedded content/);
    await choose(s.page, "Save choices");
    await scrollWidgets(s.page);
    await s.page.locator("#reviews-script").waitFor({ state: "attached" });
    assert.equal(await s.page.locator("iframe").count(), 1);
    assert.equal(await s.page.locator("#google-analytics").count(), 1);
    assert.deepEqual(configs(await commands(s.page)), [GA]);
    assert.ok(s.requests.some(url => url.includes("widget.anghami.com")));
    assert.ok(s.requests.some(url => url.includes("elfsightcdn.com")));
    const second = await s.context.newPage();
    await second.goto(origin + "/");
    await second.locator("#google-analytics").waitFor({ state: "attached" });
    await openSettings(s.page);
    const reloadFirst = s.page.waitForEvent("load");
    const reloadSecond = second.waitForEvent("load");
    await choose(s.page, "Reject all");
    await Promise.all([reloadFirst, reloadSecond]);
    s.requests.length = 0;
    await scrollWidgets(s.page);
    await scrollWidgets(second);
    await contact(s.page);
    noVendors(s);
    assert.equal(await s.page.locator("iframe, #reviews-script, #google-analytics").count(), 0);
    assert.equal(await second.locator("iframe, #reviews-script, #google-analytics").count(), 0);
    await finish(s, "analytics-only, later embeds, no duplicate loader, cross-tab withdrawal");
  }
  {
    const s = await session();
    await checkChoice(s.page, /Advertising measurement/);
    await choose(s.page, "Save choices");
    await s.page.locator("#google-analytics").waitFor({ state: "attached" });
    await scrollWidgets(s.page);
    await contact(s.page);
    assert.deepEqual(configs(await commands(s.page)), [ADS]);
    assert.deepEqual(events(await commands(s.page)).at(-1), ["event", "contact_intent", { method: "whatsapp_direct", send_to: [ADS] }]);
    assert.equal(s.requests.length, 1);
    assert.ok(s.requests[0].includes(ADS));
    await finish(s, "Ads-only consent and contact intent routing");
  }
  {
    const s = await session();
    await choose(s.page, "Accept all");
    await s.page.locator("#google-analytics").waitFor({ state: "attached" });
    await scrollWidgets(s.page);
    await contact(s.page);
    const calls = await commands(s.page);
    assert.deepEqual(configs(calls), [GA, ADS]);
    assert.deepEqual(events(calls).at(-1)[2].send_to, [GA, ADS]);
    assert.deepEqual(calls[0].slice(0, 2), ["consent", "default"]);
    const update = calls.find(c => c[0] === "consent" && c[1] === "update");
    assert.deepEqual(update[2], { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "denied" });
    assert.ok(calls.indexOf(update) < calls.findIndex(c => c[0] === "config"));
    await s.page.reload();
    await s.page.locator("#google-analytics").waitFor({ state: "attached" });
    assert.equal(await panel(s.page).count(), 0);
    assert.deepEqual(configs(await commands(s.page)), [GA, ADS]);
    await finish(s, "accept all, consent command order, both destinations, returning visitor");
  }
  {
    const s = await session();
    await checkChoice(s.page, /Embedded content/);
    await choose(s.page, "Save choices");
    await scrollWidgets(s.page);
    await s.page.locator("#reviews-script").waitFor({ state: "attached" });
    assert.equal(await s.page.locator("iframe").count(), 1);
    assert.equal(await s.page.locator("#google-analytics").count(), 0);
    assert.equal(await commands(s.page).then(c => c.length), 0);
    assert.ok(s.requests.every(url => url.includes("anghami.com") || url.includes("elfsightcdn.com")));
    await finish(s, "embeds-only consent never enables Google tracking");
  }
  {
    const s = await session({ setup: () => {
      window.localStorage.setItem("deejoe:consent:v1", '{"version":1,"analytics":"true"}');
      delete window.IntersectionObserver;
    } });
    await scrollWidgets(s.page);
    noVendors(s);
    await choose(s.page, "Reject all");
    noVendors(s);
    await finish(s, "malformed preferences and missing IntersectionObserver");
  }
  {
    const s = await session({ setup: () => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage blocked"); } });
    } });
    await choose(s.page, "Reject all");
    noVendors(s);
    await s.page.reload();
    await panel(s.page).waitFor();
    noVendors(s);
    await finish(s, "unavailable storage remains fail closed");
  }
  {
    const s = await session({ host: "http://localhost" });
    await checkChoice(s.page, /Analytics/);
    await checkChoice(s.page, /Advertising measurement/);
    await choose(s.page, "Save choices");
    await scrollWidgets(s.page);
    await contact(s.page);
    noVendors(s);
    assert.deepEqual(await commands(s.page), []);
    await finish(s, "local preview never sends measurement");
  }
  console.log(cases.map(name => "PASS " + name).join("\n"));
} finally {
  await browser.close();
}
