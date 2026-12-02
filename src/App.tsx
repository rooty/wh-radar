import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGS, normalizeLang } from "../shared/i18n";

type Health = "checking" | "ok" | "error";

const LANG_NAMES: Record<string, string> = {
  ru: "Русский",
  en: "English",
  uk: "Українська",
  pl: "Polski",
};

export default function App() {
  const { t, i18n } = useTranslation();
  const [health, setHealth] = useState<Health>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(() => setHealth("ok"))
      .catch(() => setHealth("error"));
  }, []);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-9 w-9" />
          <div>
            <h1 className="text-xl font-semibold">{t("app.title")}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("app.tagline")}</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">{t("lang.label")}</span>
          <select
            className="rounded-md border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
            value={normalizeLang(i18n.resolvedLanguage)}
            onChange={(e) => void i18n.changeLanguage(e.target.value)}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </label>
      </header>

      <main className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p
          className={
            health === "ok"
              ? "text-emerald-600"
              : health === "error"
                ? "text-rose-600"
                : "text-slate-500"
          }
        >
          {t(`status.${health}`)}
        </p>
      </main>
    </div>
  );
}
