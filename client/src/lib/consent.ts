// First-party preferences only. No vendor calls or identifiers are needed to record a choice.
export type Consent = { analytics: boolean; advertising: boolean; embeds: boolean };
export const CONSENT_KEY = "deejoe:consent:v1";
export const DENIED: Consent = { analytics: false, advertising: false, embeds: false };
const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
const listeners = new Set<() => void>();
let current: Consent | null = null;
let initialized = false;
let reloading = false;

export function parseConsent(raw: string | null, now = Date.now()): Consent | null {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || value.version !== 1 || !Number.isFinite(value.savedAt) ||
        value.savedAt > now || now - value.savedAt >= MAX_AGE ||
        typeof value.analytics !== "boolean" ||
        typeof value.advertising !== "boolean" ||
        typeof value.embeds !== "boolean") return null;
    return { analytics: value.analytics, advertising: value.advertising, embeds: value.embeds };
  } catch { return null; }
}

export function getConsent() { return reloading ? null : current; }
export function getServerConsent(): Consent | null { return null; }
export function subscribeConsent(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function readConsent() {
  try { return parseConsent(window.localStorage.getItem(CONSENT_KEY)); }
  catch { return null; }
}

function same(a: Consent | null, b: Consent | null) {
  return a === b || !!a && !!b &&
    a.analytics === b.analytics && a.advertising === b.advertising && a.embeds === b.embeds;
}

function clearDeniedGoogleCookies(next: Consent) {
  // Remove accessible legacy/withdrawn first-party Google cookies. A site cannot
  // delete HttpOnly or third-party cookies; don't touch unrelated storage.
  try {
    const path = window.location.pathname;
    const paths = new Set(["/", ...path.split("/").slice(0, -1).map((_, i, parts) =>
      parts.slice(0, i + 1).join("/") + "/"), path]);
    const domains = ["", window.location.hostname, ...(window.location.hostname.endsWith("deejoelb.com") ? ["deejoelb.com"] : [])];
    for (const entry of document.cookie.split(";")) {
      const name = entry.split("=")[0].trim();
      const analytics = /^(_ga($|_)|_gid$|_gat($|_))/.test(name);
      const ads = /^(_gcl($|_)|_gac($|_)|__gads$|__gpi$|_gads$)/.test(name);
      if ((!next.analytics && analytics) || (!next.advertising && ads)) {
        for (const cookiePath of paths) for (const domain of domains) {
          document.cookie = name + "=; Max-Age=0; path=" + cookiePath + (domain ? "; domain=" + domain : "");
        }
      }
    }
  } catch { /* Storage can be disabled; measurement remains blocked. */ }
}

function apply(next: Consent | null) {
  if (reloading) return;
  const reduced = current && (["analytics", "advertising", "embeds"] as const)
    .some(key => current![key] && !next?.[key]);
  if (same(current, next)) return;
  current = next;
  // A loaded third-party script cannot reliably be unloaded. Stop app-level
  // events, update the tag to denied, and replace the document on withdrawal.
  reloading = !!reduced;
  for (const listener of listeners) listener();
  clearDeniedGoogleCookies(next ?? DENIED);
  if (reloading) window.location.reload();
}

export function initializeConsent() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  current = readConsent();
  clearDeniedGoogleCookies(current ?? DENIED);
  window.addEventListener("storage", event => {
    if (event.key === CONSENT_KEY || event.key === null) apply(readConsent());
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) apply(readConsent());
  });
}

export function saveConsent(next: Consent) {
  if (typeof window === "undefined" || reloading) return;
  const choice = { analytics: next.analytics === true, advertising: next.advertising === true, embeds: next.embeds === true };
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), ...choice }));
  } catch {
    // Use the explicit choice for this document only if preferences cannot be saved.
    try { window.localStorage.removeItem(CONSENT_KEY); } catch { /* unavailable */ }
  }
  apply(choice);
}
