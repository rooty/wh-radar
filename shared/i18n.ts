export const SUPPORTED_LANGS = ["ru", "en", "uk", "pl"] as const;
export type Lang = (typeof SUPPORTED_LANGS)[number];
export const DEFAULT_LANG: Lang = "ru";

export function normalizeLang(code: string | undefined | null): Lang {
  const base = (code ?? "").toLowerCase().split(/[-_]/)[0];
  return (SUPPORTED_LANGS as readonly string[]).includes(base) ? (base as Lang) : DEFAULT_LANG;
}
