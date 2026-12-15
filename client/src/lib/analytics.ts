import { getConsent } from "./consent";
import { ADS_ID, GA_ID, isProductionHost } from "./load-analytics";

type IntentEvent = "contact_intent" | "music_open" | "reviews_open";
export function trackIntent(event: IntentEvent, method: string) {
  try {
    const consent = getConsent();
    if (!consent || !isProductionHost(window.location.hostname)) return;
    const destinations: string[] = [];
    if (consent.analytics) destinations.push(GA_ID);
    // Preserve the existing contact-intent signal for authorized Ads measurement.
    // No conversion label exists in the repository; don't fabricate a conversion.
    if (consent.advertising && event === "contact_intent") destinations.push(ADS_ID);
    if (!destinations.length) return;
    const analytics = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
    analytics?.("event", event, { method, send_to: destinations });
  } catch { /* Tracking must never interrupt navigation or contact. */ }
}
