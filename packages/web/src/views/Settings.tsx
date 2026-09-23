import type { Settings as ApiSettings } from "@hat/core";
import { CAPTURE_LEVELS } from "@hat/core/enums";
import { SUPPORTED_LOCALES } from "@hat/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, Form, Input, Label, NumberField, Radio, RadioGroup } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { api, send } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import {
  applyAppearance,
  DENSITIES,
  type Density,
  readPref,
  THEMES,
  type Theme,
  writePref,
} from "../prefs.ts";

const radio =
  "flex cursor-default items-start gap-2 rounded px-2 py-1.5 outline-none before:mt-1 before:size-4 before:shrink-0 before:rounded-full before:border-2 before:border-[var(--muted)] data-[selected]:before:border-[5px] data-[selected]:before:border-[var(--focus)] hover:bg-surface-2";

function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <RadioGroup value={value} onChange={onChange} className="flex flex-col gap-1">
      <Label className="font-bold">{label}</Label>
      {children}
    </RadioGroup>
  );
}

function Appearance() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<Theme>((readPref("theme") as Theme | null) ?? "system");
  const [density, setDensity] = useState<Density>(
    (readPref("density") as Density | null) ?? "comfortable",
  );
  return (
    <section
      aria-labelledby="appearance-title"
      className="rounded-lg border border-line bg-surface p-6"
    >
      <h2 id="appearance-title" className="signage text-xl">
        {t("web.settings.appearance")}
      </h2>
      <p className="mb-4 text-sm text-muted">{t("web.settings.localOnly")}</p>
      <div className="grid gap-6 sm:grid-cols-3">
        <Choice
          label={t("web.settings.language")}
          value={i18n.language}
          onChange={(v) => {
            writePref("language", v);
            void i18n.changeLanguage(v);
          }}
        >
          {SUPPORTED_LOCALES.map((l) => (
            <Radio key={l} value={l} className={radio} lang={l}>
              {t(`web.settings.languages.${l}`)}
            </Radio>
          ))}
        </Choice>
        <Choice
          label={t("web.settings.theme")}
          value={theme}
          onChange={(v) => {
            setTheme(v as Theme);
            writePref("theme", v);
            applyAppearance(v as Theme, density);
          }}
        >
          {THEMES.map((v) => (
            <Radio key={v} value={v} className={radio}>
              {t(`web.settings.themes.${v}`)}
            </Radio>
          ))}
        </Choice>
        <Choice
          label={t("web.settings.density")}
          value={density}
          onChange={(v) => {
            setDensity(v as Density);
            writePref("density", v);
            applyAppearance(theme, v as Density);
          }}
        >
          {DENSITIES.map((v) => (
            <Radio key={v} value={v} className={radio}>
              {t(`web.settings.densities.${v}`)}
            </Radio>
          ))}
        </Choice>
      </div>
    </section>
  );
}

function Capture() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => api<ApiSettings>("/api/settings"),
  });
  const [draft, setDraft] = useState<ApiSettings>({});
  const save = useMutation({
    mutationFn: (body: ApiSettings) => send<ApiSettings>("/api/settings", "PUT", body),
    onSuccess: (data) => {
      client.setQueryData(["settings"], data);
      void client.invalidateQueries({ queryKey: ["board"] });
    },
  });
  if (settings.isPending) return <Loading />;
  if (settings.isError)
    return <ErrorState error={settings.error} retry={() => settings.refetch()} />;
  const current: {
    captureLevel: NonNullable<ApiSettings["captureLevel"]>;
    staleAfterMinutes: number;
  } = {
    captureLevel: draft.captureLevel ?? settings.data.captureLevel ?? "metadata",
    staleAfterMinutes: draft.staleAfterMinutes ?? settings.data.staleAfterMinutes ?? 10,
  };
  return (
    <section
      aria-labelledby="capture-title"
      className="rounded-lg border border-line bg-surface p-6"
    >
      <h2 id="capture-title" className="signage mb-4 text-xl">
        {t("web.settings.capture")}
      </h2>
      <Form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(current);
        }}
      >
        <Choice
          label={t("web.settings.captureLevel")}
          value={current.captureLevel}
          onChange={(v) =>
            setDraft({ ...draft, captureLevel: v as NonNullable<ApiSettings["captureLevel"]> })
          }
        >
          {CAPTURE_LEVELS.map((v) => (
            <Radio key={v} value={v} className={radio}>
              {t(`web.settings.captureLevels.${v}`)}
            </Radio>
          ))}
        </Choice>
        <NumberField
          value={current.staleAfterMinutes}
          onChange={(v) => setDraft({ ...draft, staleAfterMinutes: v })}
          minValue={1}
          maxValue={1440}
          className="flex max-w-md flex-col gap-1"
        >
          <Label className="font-bold">{t("web.settings.staleAfter")}</Label>
          <Input className="mono w-28 rounded border border-line bg-bg px-3 py-2" />
        </NumberField>
        <div className="flex items-center gap-3">
          <Button
            type="submit"
            className="rounded border border-line bg-surface-2 px-4 py-2 font-bold outline-none hover:border-[var(--brand)]"
          >
            {t("web.settings.save")}
          </Button>
          {save.isSuccess && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-sm"
              style={{ color: "var(--st-done)" }}
            >
              <Check aria-hidden size={16} />
              {t("web.settings.saved")}
            </span>
          )}
        </div>
      </Form>
    </section>
  );
}

export function Settings() {
  const { t } = useTranslation();
  return (
    <div className="max-w-4xl space-y-[var(--gap)]">
      <h1 className="signage text-3xl">{t("web.settings.title")}</h1>
      <Appearance />
      <Capture />
    </div>
  );
}
