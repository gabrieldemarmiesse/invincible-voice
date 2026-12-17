import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth-fetch";

/** `local`: spoken on the device by Pocket TTS, not through /api/tts. */
export type Voice = { id: string; name: string; local: boolean };

/** The voice of the account, null until known. */
export function useVoice(): { voice: Voice | null; voiceFailed: boolean } {
  const [voice, setVoice] = useState<Voice | null>(null);
  const [voiceFailed, setVoiceFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authFetch("/api/voices")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: { provider: string; voice_id: string; name: string }) => {
        if (!cancelled)
          setVoice({ id: data.voice_id, name: data.name, local: data.provider === "local" });
      })
      .catch(() => {
        if (!cancelled) setVoiceFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { voice, voiceFailed };
}
