import type { Lang } from "@/lib/languages";
import { supabase } from "@/integrations/supabase/client";

/** fetch() that attaches the signed-in user's session to our own API routes. */
export async function authFetch(input: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set("authorization", `Bearer ${data.session.access_token}`);
  return fetch(input, { ...init, headers });
}

export const ERROR_HINTS: Record<string, string> = {
  no_ai_key: "Ajoutez votre clé Claude, ChatGPT ou Mistral dans les Paramètres (⚙).",
  ai_key_rejected:
    "Votre clé d'IA est refusée par le fournisseur. Vérifiez-la ou remplacez-la dans les Paramètres (⚙).",
  ai_no_plan:
    "Votre clé d'IA est valide, mais votre compte ne peut pas encore générer de réponses. Chez Mistral, la formule gratuite ne suffit pas : sur admin.mistral.ai, ajoutez une carte et du crédit dans Facturation, activez « API Pay-As-You-Go » dans Abonnement, puis réessayez dans quelques minutes.",
  ai_no_credit:
    "Votre compte d'IA (Claude, ChatGPT ou Mistral) n'a plus de crédit ou a atteint sa limite. Ajoutez du crédit chez le fournisseur, puis réessayez.",
  no_voice: "Ajoutez votre clé et votre voix dans les Paramètres (⚙).",
  voice_text_too_long:
    "Ce message dépasse 1 500 caractères, la limite de l'offre gratuite Gradium. Raccourcissez-le ou passez à une offre payante.",
  local_voice_download:
    "La voix sur l'appareil n'a pas pu être téléchargée. Vérifiez votre connexion : la première lecture télécharge environ 220 Mo, une seule fois par langue.",
  local_voice_crashed:
    "La voix sur l'appareil s'est arrêtée, sans doute faute de mémoire. Fermez d'autres onglets et réessayez, ou ajoutez une clé ElevenLabs ou Gradium dans les Paramètres (⚙).",
  local_voice_clone:
    "Votre voix n'a pas pu être créée sur l'appareil. Essayez un autre enregistrement, au calme.",
};

const GERMAN_ERROR_HINTS: Record<string, string> = {
  no_ai_key: "Fügen Sie Ihren Claude-, ChatGPT- oder Mistral-Schlüssel in den Einstellungen (⚙) hinzu.",
  ai_key_rejected: "Ihr KI-Schlüssel wurde vom Anbieter abgelehnt. Prüfen oder ersetzen Sie ihn in den Einstellungen (⚙).",
  ai_no_plan: "Ihr KI-Schlüssel ist gültig, aber Ihr Konto hat noch keinen API-Zugang. Bei Mistral: Hinterlegen Sie auf admin.mistral.ai eine Karte und Guthaben unter Facturation und aktivieren Sie API Pay-As-You-Go unter Abonnement.",
  ai_no_credit: "Ihr KI-Konto hat kein Guthaben mehr oder hat sein Limit erreicht. Laden Sie beim Anbieter Guthaben auf und versuchen Sie es erneut.",
  no_voice: "Fügen Sie Ihren Schlüssel und Ihre Stimme in den Einstellungen (⚙) hinzu.",
  voice_text_too_long: "Diese Nachricht überschreitet das Limit von 1.500 Zeichen des kostenlosen Gradium-Tarifs. Kürzen Sie sie oder wählen Sie einen kostenpflichtigen Tarif.",
  local_voice_download: "Die Stimme auf dem Gerät konnte nicht geladen werden. Prüfen Sie Ihre Verbindung: Beim ersten Vorlesen werden einmalig pro Sprache etwa 220 MB geladen.",
  local_voice_crashed: "Die Stimme auf dem Gerät wurde beendet, vermutlich wegen zu wenig Speicher. Schließen Sie andere Tabs und versuchen Sie es erneut, oder fügen Sie in den Einstellungen (⚙) einen ElevenLabs- oder Gradium-Schlüssel hinzu.",
  local_voice_clone: "Ihre Stimme konnte auf dem Gerät nicht erstellt werden. Versuchen Sie eine andere, ruhige Aufnahme.",
};

export function aiErrorHint(code: string, lang: Lang): string | undefined {
  return lang === "de" ? GERMAN_ERROR_HINTS[code] : ERROR_HINTS[code];
}

/** Tells apart a refused generation, an unreachable site and a browser that could not play the sound. */
export function ttsErrorMessage(err: unknown, fallback: string, lang: Lang) {
  const message = err instanceof Error ? err.message : "";
  const hint = aiErrorHint(message, lang);
  if (hint) return hint;
  if (typeof DOMException !== "undefined" && err instanceof DOMException) {
    return lang === "de"
      ? `Der Ton wurde erzeugt, aber Ihr Browser konnte ihn nicht abspielen (${err.name}). Tippen Sie erneut auf „Vorlesen“.`
      : lang === "fr"
      ? `Le son a bien été généré, mais votre navigateur n'a pas pu le lire (${err.name}). Touchez « Lire » à nouveau.`
      : `The sound was generated, but your browser could not play it (${err.name}). Tap "Play" again.`;
  }
  if (err instanceof TypeError) {
    return lang === "de"
      ? "Die Seite konnte nicht erreicht werden. Prüfen Sie Ihre Verbindung oder deaktivieren Sie Ihren Inhaltsblocker."
      : lang === "fr"
      ? "Le site n'a pas pu être joint. Vérifiez votre connexion ou désactivez votre bloqueur de contenu."
      : "The site could not be reached. Check your connection or turn off your content blocker.";
  }
  const code = /^[a-z_]{3,40}$/.test(message) ? ` (${message})` : "";
  return fallback + code;
}
