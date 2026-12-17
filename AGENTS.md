# Project rules

- Share supported discussion languages through src/lib/languages.ts in UI and request validation; append the German instruction in both AI modes so input language cannot override the selected German output.

- Share AI reference-document limits between request validation and document composition, counting document headings and separators; why: large personal documents must not make either speaking mode submit an invalid request.

- Store favorite sentence snapshots in user_favorites with owner-only RLS, and share their account-scoped Query state through FavoritesProvider; why: stars and the favorites tab must agree across modes without leaking data between accounts.
- Keep favorite categories in a shared client-safe module and persist category-only updates under owner-scoped RLS; why: grouping and selectors must agree without allowing ownership or sentence changes.
- Keep option choices in discussions, favorites and settings as visible PillGroup buttons with at least 48px targets and a checked active state, not dropdown menus; why: eye-gaze users must be able to select them directly.

- Count each playback start through `project.phrase_read` directly in the existing player callbacks with only a `dire` or `ask` mode; why: readings must remain separate from AI generations, exclude failures before audio starts, and include replays and typed phrases without recording text.

- Count successful nonempty AI responses through `project.phrase_generated` directly in the existing handlers, with only an `improve` or `ask` mode; why: anonymous aggregate measurement must exclude typed text, edits, playback and failures.

- Every /api/* route calls `getUserContext` (src/lib/server-user.ts) and uses the caller's own keys from `user_settings`; why: each account pays for its own AI and voice usage.
- The browser calls our API routes through `authFetch` (src/lib/auth-fetch.ts); why: routes reject requests without the user's session.
- The whole app sits behind `AuthGate` in __root (Google sign-in); why: everything is personal per account.
- Both speaking views use the shared authenticated PCM streaming player, with provider sample rates and abortable playback; why: audio starts before synthesis finishes, including on Safari, without putting credentials in audio URLs.
- Keep API setup explanations in the shared AiApiHelp component used by settings and the guide; why: provider steps, billing caveats and troubleshooting must stay consistent.
- Read Mistral answers through `mistralText` (src/lib/server-user.ts) and keep its reasoning short; why: the model returns its reasoning as separate parts before the answer and spends the token budget on it.
- Mistral falls back to `mistral-small-latest` when the account's plan refuses the large model (`tier_not_allowed`), and plan/budget refusals map to `ai_no_plan`, not `ai_key_rejected`; why: a valid key without an API plan must not be reported as a wrong key.
- Pocket TTS (`voice_provider` `pocket`) is the first and default voice provider, and accounts without a usable ElevenLabs or Gradium voice also speak with it on the device (wasm/pocket-tts, built into src/lib/pocket-tts/pkg with `bun run build:pocket-tts`): `/api/voices` answers the `local` provider, and the gated weights come through `/api/pocket-tts`, which signs Hugging Face URLs with the server's `HF_TOKEN`; why: the voice must work without any key, keep audio streaming on long texts, and never expose the token.
- Keep a cloned on-device voice as its audio sample plus one voice state (KV cache) per language model, in the device cache only; why: the encoder runs once per language, and the voice never leaves the device.
