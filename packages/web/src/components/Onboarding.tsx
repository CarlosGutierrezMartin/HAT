import { useTranslation } from "react-i18next";
import { Glyph } from "./Glyph.tsx";
import { Logo } from "./Logo.tsx";

/** Empty state that teaches what to do next (brief §14, view 5). */
export function Onboarding() {
  const { t } = useTranslation();
  const step = "flex gap-3 items-baseline";
  const num = "mono shrink-0 text-sm text-brand";
  return (
    <section
      aria-labelledby="onboarding-title"
      className="mx-auto max-w-2xl border border-line bg-surface p-8"
    >
      <Logo size="large" />
      <h1 id="onboarding-title" className="signage mt-6 text-2xl">
        {t("web.onboarding.title")}
      </h1>
      <p className="mt-2 text-muted">{t("web.onboarding.body")}</p>
      <ol className="mt-6 space-y-4">
        <li className={step}>
          <span className={num}>[1]</span>
          <div>
            {t("web.onboarding.step1")}
            <pre className="mono mt-2 border-l-2 border-brand bg-surface-2 px-3 py-2 text-sm">
              <Glyph char="$ " className="text-muted" />
              hat init
            </pre>
          </div>
        </li>
        <li className={step}>
          <span className={num}>[2]</span>
          {t("web.onboarding.step2")}
        </li>
        <li className={step}>
          <span className={num}>[3]</span>
          {t("web.onboarding.step3")}
        </li>
      </ol>
      <p className="mt-6 inline-flex items-center gap-2 text-sm text-muted">
        <Glyph char="[✓]" className="text-[var(--st-done)]" />
        {t("web.onboarding.privacy")}
      </p>
    </section>
  );
}
