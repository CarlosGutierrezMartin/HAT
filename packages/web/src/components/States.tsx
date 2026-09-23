import { useTranslation } from "react-i18next";
import { ApiError, token } from "../api.ts";

export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-muted">
      {t("web.app.loading")}
    </p>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useTranslation();
  const unauthorized = !token || (error instanceof ApiError && error.status === 401);
  return (
    <div role="alert" className="rounded-lg border border-line bg-surface p-6">
      <p className="font-bold">{unauthorized ? t("web.app.noToken") : t("web.app.error")}</p>
      {!unauthorized && retry && (
        <button
          type="button"
          onClick={retry}
          className="mt-3 rounded border border-line px-3 py-1.5 hover:bg-surface-2"
        >
          {t("web.app.retry")}
        </button>
      )}
    </div>
  );
}
