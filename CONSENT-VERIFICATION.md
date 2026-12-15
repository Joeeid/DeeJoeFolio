# DeeJoe — consent remediation and verification

**Review date:** 15 December 2026. Base: `main` at `f044cbb`.
The December 7 consentmanager email reported **3 problematic cookies from 2 vendors**
and **3 non-essential vendors loading without consent**. The summary email does not
name the individual cookies/vendors; the full signed-in crawler report was not
inspected. These are the source-code findings, not confirmed crawler attribution.

## Findings and changes

| Integration | Previous behavior | New behavior |
| --- | --- | --- |
| Google Analytics (`G-6T2T1YX836`) | Unconditional production loader | Basic Consent Mode v2; analytics opt-in gates configuration |
| Google Ads (`AW-17872176537`) | Configured with GA at startup | Advertising-measurement opt-in gates configuration; personalization stays denied |
| Elfsight Google reviews | Platform JS on viewport approach (or immediate fallback) | Embedded-content opt-in AND viewport proximity; no widget target in static HTML |
| Anghami player | Iframe on viewport approach (or immediate fallback) | Embedded-content opt-in AND viewport proximity; no iframe before permission |
| Instagram, WhatsApp, mail, Anghami and Google links | External navigation | Kept; links do not preload optional vendors |
| Brand font, images, stylesheet, static JSON-LD, Search Console metadata | First-party resources or non-executing metadata | Unchanged |

There is no consentmanager CMP snippet or consent API in the reviewed repository.
This change therefore supplies a self-contained first-party English/Arabic preference
interface (not a consentmanager account integration). No account-specific CMP ID
was invented. If a managed CMP is required, use its verified vendor/purpose IDs
as the authoritative source of consent rather than running two overlapping banners.

Preferences are a versioned first-party localStorage record, valid for 180 days;
missing, expired, malformed, or unreadable values allow nothing. No identifiers
are generated for preference storage. The footer settings button is always
available; rejecting is as easy as accepting. The booking form still works
without tracking. Permission reductions prevent app events immediately and reload
the document to stop already-running vendor scripts. This may discard an unsubmitted
form; the UI warns about the reload. Other tabs synchronize via storage events and
restored pages recheck saved preferences. Preferences are per browser/origin.

Known accessible Google first-party cookies are cleared for denied purposes,
including legacy cookies. Other origins' cookies and HttpOnly cookies cannot be
deleted by this site's JS. A loaded Google tag gets a denied consent update before
withdrawal reload; Google may send consent-status traffic during that transition.
No app measurement events are emitted during it. Verify that no denied-category
tracking resumes in the new document.

Google's **basic**, not advanced, approach is intentional: advanced mode can send
cookieless measurement before consent. See:
- https://developers.google.com/tag-platform/security/concepts/consent-mode
- https://developers.google.com/tag-platform/security/guides/consent
- https://developers.google.com/tag-platform/gtagjs/reference/parameters
- https://developers.google.com/tag-platform/gtagjs/routing

## Conversion semantics and required account checks

The source contains no Ads conversion label (no `AW-.../LABEL` send_to or explicit
`conversion` event). It has `contact_intent` for WhatsApp/email form and direct
contact clicks. That event and its method are preserved, sent to GA when analytics
is permitted and routed to the Ads destination when advertising measurement is
permitted. Music and reviews intent events are GA-only. No events before permission
are buffered/replayed. Do not assume a custom event sent to an Ads destination is
an actual recorded Ads conversion; a real Ads conversion requires the correct
account action/label or an existing imported GA key event.

**Before approving publication:**
1. In Google tag settings, inspect destination links/merged tags. GA-only permission
   must not implicitly load or send to Ads, and Ads-only must not implicitly send
   to GA. Unlink/separate tags if necessary; code cannot control account-side
   destination configuration. Check each partial mode with actual network requests
   and Google Tag Assistant. Do not release if either leaks into the denied purpose.
2. In GA4, check the `contact_intent` key event and Ads imports. Confirm that
   analytics-only visits are not used for advertising measurement. Disable or change
   an import that cannot respect advertising consent. Verify the real conversion
   action/label if direct Ads conversion tracking is needed; no label was assumed.
3. Review enhanced measurement (particularly outbound clicks and form interactions),
   automated event collection, user-provided data and enhanced conversion settings.
   Booking fallback links include user-entered text in their destinations; do not
   allow Google to collect those URLs or booking form details. Disable conflicting
   automated collection in the accounts. Explicit app events send only the method
   and destination IDs; no names, email addresses, phone numbers, or messages.
4. Verify privacy disclosure, vendor/purpose classification, retention, and the
   actual list of cookies in consentmanager. Personalization is deliberately denied
   even on Accept all: this implementation supports ad attribution, not remarketing.
   This is a technical remediation, not an assertion of complete legal compliance.

## Regression suite (local; no publishing)

From the repo root with Node 24:
```bash
npm ci
npm run check
npm test
npm run build
npm run check:build
```

Optional browser regression (installs nothing into the committed dependency lockfile):
```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/verify-consent-browser.mjs
```
Set `CHROMIUM_PATH` to an installed Chromium executable if necessary. The browser
test intercepts **every** request, serves the built files at a simulated production
origin, and stubs Google, Elfsight and Anghami. It exercises real DOM events,
hydration, navigation, request gating and dataLayer order/routing without sending
events to real accounts. It cannot validate account-side behavior or real vendor
cookies. No change to normal dependencies is required.

## Manual browser and crawler verification

1. **Before approval:** serve the built static site locally using `npm run preview`
   at http://127.0.0.1:4173. Inspect desktop/mobile and English/Arabic layout.
   Localhost deliberately never loads Google tags. Run the offline automated
   production-origin test above to exercise Google without live tracking.
2. Use a clean browser profile (no ad blocker; disable cache; preserve Network log).
   For real tag validation, use an approved isolated QA deployment/test Google
   property or a local HTTPS override with test IDs. Never create real conversion
   records or deploy the patch just for testing without approval.
3. Clear cookies and site data in DevTools > Application > Storage. Reload.
   Do not interact with the consent panel yet. Scroll fully through music/reviews.
   In Network filter `googletagmanager|google-analytics|analytics.google.com|doubleclick|googleadservices|googlesyndication|elfsight|anghami`.
   Confirm no optional vendor requests; Application > Cookies must not show new
   `_ga*`, `_gcl*`, or other nonessential cookies. No Google tag or vendor iframe
   should exist. Click Reject all; reload/revisit the Arabic page and verify again.
4. Clear site data between scenarios and use Privacy & cookie settings to choose:

   | Consent | Expected app requests & commands |
   | --- | --- |
   | None / reject | No Google script, Anghami iframe, Elfsight script or app events |
   | Analytics only | GA config/page view/intent; no Ads config or embeds |
   | Ads measurement only | Ads config and contact intent only; no GA config or embeds |
   | Embedded content only | Anghami and Elfsight near viewport; no Google measurement tag |
   | Accept all | One Google script, both permitted configs and widgets; no personalization |

   Inspect Network for unexpected real destination requests even if the app command
   list is correct. In Console, `window.dataLayer?.map(v => Array.from(v))`
   should show all four default fields denied, then the appropriate update before
   config/event. Google Tag Assistant can verify the consent types and destinations.
   Check the return visit restores the exact choice and does not require accepting
   again. Test switching permissions without duplicate tag/config insertion.
5. With all granted, open the footer settings and Reject all. The page reloads.
   After the new document loads, scroll widgets and attempt contact again. No
   optional vendors should load and no app events should be sent; check first-party
   cookie cleanup, settings persistence, and that a second open tab also reloads.
6. With measurement off, click direct WhatsApp/email or submit a valid booking form;
   the handoff must still work. Use dummy data and do not send a real message. With
   analytics on, verify just one `contact_intent` for each actual contact action,
   method only; it must not count a confirmed booking. Verify no conversions fire
   on ordinary page load. Keep direct Anghami/profile and Google reviews links
   usable without allowing embeds.
7. **Only after release approval** and authorized tag/account checks, run
   consentmanager's crawler on the actual public site and inspect the full cookie
   and vendor lists against the December 7 report. Pass requires zero unauthorized
   nonessential vendors/cookies on fresh and reject visits, including deep/Arabic
   URLs, not just a lower risk score. Keep before/after results for review.

## Publishing boundary

GitHub Pages deploys when `main` is pushed or the workflow is dispatched.
This change is prepared on a local branch; no push, PR, merge, Pages workflow,
or deployment is authorized. Review the patch and account checks first.
