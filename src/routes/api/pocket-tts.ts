import { createFileRoute } from "@tanstack/react-router";
import "@tanstack/react-start";
import { getUserContext, jsonResponse } from "@/lib/server-user";
import {
  pocketFileKey,
  pocketFiles,
  pocketLanguage,
  type PocketFile,
} from "@/lib/pocket-tts/models";

/**
 * The gated weights (kyutai/pocket-tts, which holds the voice-cloning encoder) as a signed CDN URL
 * valid about an hour: the Hub answers our token's request with a redirect, which the browser then
 * follows without any credential. Public files are returned as they are.
 */
async function signedUrl(file: PocketFile, token: string): Promise<string | null> {
  const url = pocketFileKey(file);
  if (file.repo !== "kyutai/pocket-tts") return url;
  const r = await fetch(url, {
    method: "HEAD",
    headers: { authorization: `Bearer ${token}` },
    redirect: "manual",
  });
  const location = r.headers.get("location");
  if (r.status >= 300 && r.status < 400 && location) return new URL(location, url).toString();
  console.error("Hugging Face signing error", r.status, file.path);
  return null;
}

export const Route = createFileRoute("/api/pocket-tts")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ctx = await getUserContext(request);
        if (ctx instanceof Response) return ctx;
        const token = process.env.HF_TOKEN;
        if (!token) return jsonResponse({ error: "missing_key" }, 500);

        const language = pocketLanguage(new URL(request.url).searchParams.get("lang") ?? "");
        if (!language) return jsonResponse({ error: "bad_request" }, 400);

        const files = pocketFiles(language);
        const entries = await Promise.all(
          Object.entries(files).map(async ([name, file]) => {
            const url = await signedUrl(file, token);
            return [name, url && { key: pocketFileKey(file), url }] as const;
          }),
        );
        if (entries.some(([, value]) => !value))
          return jsonResponse({ error: "upstream_error" }, 502);
        return new Response(JSON.stringify({ files: Object.fromEntries(entries) }), {
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      },
    },
  },
});
