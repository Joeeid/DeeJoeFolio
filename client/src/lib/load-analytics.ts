import { DENIED, getConsent, type Consent } from "./consent";

export const GA_ID = "G-6T2T1YX836";
export const ADS_ID = "AW-17872176537";
type GoogleWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  "ga-disable-G-6T2T1YX836"?: boolean;
};

let configuredAnalytics = false;
let configuredAds = false;
let lastConsent: string | undefined;

export function isProductionHost(hostname: string) {
  return hostname === "www.deejoelb.com" || hostname === "deejoelb.com";
}

export function googleConsent(consent: Consent) {
  return {
    analytics_storage: consent.analytics ? "granted" : "denied",
    ad_storage: consent.advertising ? "granted" : "denied",
    ad_user_data: consent.advertising ? "granted" : "denied",
    // The site needs conversion measurement, not personalized advertising.
    ad_personalization: "denied",
  };
}

export function loadAnalytics() {
  if (typeof window === "undefined" || !isProductionHost(window.location.hostname)) return;
  const consent = getConsent() ?? DENIED;
  const analyticsWindow = window as GoogleWindow;
  const existing = document.getElementById("google-analytics");
  if (!existing && !consent.analytics && !consent.advertising) return;

  try {
    if (!existing) {
      analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
      analyticsWindow.gtag = function () { analyticsWindow.dataLayer!.push(arguments); };
      analyticsWindow.gtag("consent", "default", googleConsent(DENIED));
      analyticsWindow.gtag("set", "ads_data_redaction", true);
      analyticsWindow.gtag("set", "allow_ad_personalization_signals", false);
      analyticsWindow.gtag("js", new Date());
    }

    // Basic consent mode: no tag download until consent, and only configure
    // destinations the visitor has authorized. Updates precede config/events.
    analyticsWindow["ga-disable-G-6T2T1YX836"] = !consent.analytics;
    const state = googleConsent(consent);
    const serialized = JSON.stringify(state);
    if (lastConsent !== serialized) {
      analyticsWindow.gtag?.("consent", "update", state);
      lastConsent = serialized;
    }
    if (consent.analytics && !configuredAnalytics) {
      analyticsWindow.gtag?.("config", GA_ID, {
        allow_google_signals: false, allow_ad_personalization_signals: false,
      });
      configuredAnalytics = true;
    }
    if (consent.advertising && !configuredAds) {
      analyticsWindow.gtag?.("config", ADS_ID);
      configuredAds = true;
    }
    if (!existing) {
      const script = document.createElement("script");
      script.id = "google-analytics";
      script.async = true;
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + (consent.analytics ? GA_ID : ADS_ID);
      document.head.appendChild(script);
    }
  } catch { /* Tracking must not interfere with site usage or consent controls. */ }
}
