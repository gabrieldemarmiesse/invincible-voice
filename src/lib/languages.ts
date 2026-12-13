export const LANGUAGE_CODES = ["fr", "en", "de"] as const;
export type Lang = (typeof LANGUAGE_CODES)[number];

export const LANGUAGE_OPTIONS = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
];

/** German must override input-language hints in the existing prompts. */
export function germanLanguageInstruction(lang: Lang): string {
  return lang === "de"
    ? "\n\nLANGUE PRIORITAIRE : Réponds uniquement EN ALLEMAND naturel, à la première personne (ich), même si le message ou les documents sont dans une autre langue. Conserve le sens, le ton oral et les règles de longueur."
    : "";
}