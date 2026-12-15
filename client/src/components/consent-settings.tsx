import { useEffect, useState, useSyncExternalStore } from "react";
import { DENIED, getConsent, getServerConsent, saveConsent, subscribeConsent, type Consent } from "@/lib/consent";
import type { Language } from "@/content/site";

export function useConsent() {
  return useSyncExternalStore(subscribeConsent, getConsent, getServerConsent);
}

// Reused by the footer and blocked content, including prerendered pages.
export function openConsentSettings() {
  window.dispatchEvent(new Event("deejoe:privacy-settings"));
}

export function ConsentSettings({ language = "en" }: { language?: Language }) {
  const ar = language === "ar";
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const consent = useConsent();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Consent>(DENIED);

  useEffect(() => {
    setMounted(true);
    const show = () => {
      setDraft(getConsent() ?? DENIED);
      setOpen(true);
    };
    window.addEventListener("deejoe:privacy-settings", show);
    return () => window.removeEventListener("deejoe:privacy-settings", show);
  }, []);

  function choose(choice: Consent) {
    saveConsent(choice);
    setOpen(false);
    setDraft(choice);
  }

  return <>
    <button type="button" className="privacy-link" onClick={openConsentSettings}>
      {t("Privacy & cookie settings", "إعدادات الخصوصية وملفات تعريف الارتباط")}
    </button>
    {mounted && (!consent || open) && (
      <section className="consent-panel" dir={ar ? "rtl" : "ltr"} aria-labelledby="consent-title">
        <h2 id="consent-title">{t("Your privacy choices", "خيارات الخصوصية")}</h2>
        <p>{t(
          "We use optional technologies to measure visits and booking enquiries, and to show music and reviews. Nothing optional loads unless you allow it. You can change your choices at any time.",
          "نستخدم تقنيات اختيارية لقياس الزيارات واستفسارات الحجز وعرض الموسيقى والتقييمات. لن يتم تحميل أي منها إلا بموافقتك. يمكنك تغيير اختياراتك في أي وقت."
        )}</p>
        <fieldset>
          <legend className="sr-only">{t("Optional services", "الخدمات الاختيارية")}</legend>
          {([
            ["analytics", t("Analytics — Google Analytics", "الإحصاءات — Google Analytics"), t("Measure visits and site interactions.", "قياس الزيارات والتفاعل مع الموقع.")],
            ["advertising", t("Advertising measurement — Google Ads", "قياس الإعلانات — Google Ads"), t("Measure enquiries attributed to ads; not personalized advertising.", "قياس الاستفسارات الناتجة عن الإعلانات دون إعلانات مخصصة.")],
            ["embeds", t("Embedded content — Anghami and Elfsight", "المحتوى المضمّن — Anghami وElfsight"), t("Show the player and reviews; these providers may use cookies.", "عرض مشغّل الموسيقى والتقييمات؛ قد تستخدم هذه الخدمات ملفات تعريف الارتباط.")],
          ] as const).map(([key, label, detail]) => (
            <label key={key} className="consent-option">
              <input type="checkbox" checked={draft[key]} onChange={e => setDraft(previous => ({ ...previous, [key]: e.target.checked }))} />
              <span><strong>{label}</strong><small>{detail}</small></span>
            </label>
          ))}
        </fieldset>
        <p className="consent-note">{t("Essential preference storage is always enabled. Turning off a previously allowed service reloads the page.", "يتم تخزين خيارات الخصوصية الضرورية دائماً. يؤدي إيقاف خدمة سبق السماح بها إلى إعادة تحميل الصفحة.")}</p>
        <div className="consent-actions">
          <button type="button" onClick={() => choose(DENIED)}>{t("Reject all", "رفض الكل")}</button>
          <button type="button" onClick={() => choose(draft)}>{t("Save choices", "حفظ الخيارات")}</button>
          <button type="button" onClick={() => choose({ analytics: true, advertising: true, embeds: true })}>{t("Accept all", "قبول الكل")}</button>
          {open && consent && <button type="button" onClick={() => setOpen(false)}>{t("Cancel", "إلغاء")}</button>}
        </div>
      </section>
    )}
  </>;
}
