import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Empty state that teaches what to do next (brief §14, view 5). */
export function Onboarding() {
  const { t } = useTranslation();
  const step = "flex gap-3 items-baseline";
  const num =
    "mono inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-line text-sm";
  return (
    <section
      aria-labelledby="onboarding-title"
      className="mx-auto max-w-2xl rounded-lg border border-line bg-surface p-8"
    >
      <h1 id="onboarding-title" className="signage text-3xl">
        {t("web.onboarding.title")}
      </h1>
      <p className="mt-2 text-muted">{t("web.onboarding.body")}</p>
      <ol className="mt-6 space-y-4">
        <li className={step}>
          <span className={num}>1</span>
          <div>
            {t("web.onboarding.step1")}
            <pre className="mono mt-2 rounded bg-surface-2 px-3 py-2 text-sm">hat init</pre>
          </div>
        </li>
        <li className={step}>
          <span className={num}>2</span>
          {t("web.onboarding.step2")}
        </li>
        <li className={step}>
          <span className={num}>3</span>
          {t("web.onboarding.step3")}
        </li>
      </ol>
      <p className="mt-6 inline-flex items-center gap-2 text-sm text-muted">
        <ShieldCheck aria-hidden size={16} />
        {t("web.onboarding.privacy")}
      </p>
    </section>
  );
}
