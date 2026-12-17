import { createFileRoute } from "@tanstack/react-router";
import "@tanstack/react-start";
import { getUserContext, jsonResponse } from "@/lib/server-user";
import { pocketFileKey, pocketFiles, POCKET_LANGUAGES } from "@/lib/pocket-tts/models";

/**
 * The gated weights of a language (kyutai/pocket-tts, which holds the voice-cloning encoder) as a
 * signed CDN URL valid about an hour: the Hub answers our token's request with a redirect, which
 * the browser then follows without any credential.
 */
export const Route = createFileRoute("/api/pocket-tts")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ctx = await getUserContext(request);
        if (ctx instanceof Response) return ctx;
        const token = process.env.HF_TOKEN;
        if (!token) return jsonResponse({ error: "missing_key" }, 500);

        const lang = new URL(request.url).searchParams.get("lang");
        const language = POCKET_LANGUAGES.find((name) => name === lang);
        if (!language) return jsonResponse({ error: "bad_request" }, 400);

        const url = pocketFileKey(pocketFiles(language).weights);
        const r = await fetch(url, {
          method: "HEAD",
          headers: { authorization: `Bearer ${token}` },
          redirect: "manual",
        });
        const location = r.headers.get("location");
        if (r.status < 300 || r.status >= 400 || !location) {
          console.error("Hugging Face signing error", r.status, url);
          return jsonResponse({ error: "upstream_error" }, 502);
        }
        return new Response(JSON.stringify({ url: new URL(location, url).toString() }), {
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      },
    },
  },
});
