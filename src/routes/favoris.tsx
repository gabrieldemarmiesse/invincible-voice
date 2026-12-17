import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppHeader, ModeTabs } from "@/components/Brand";
import { FavoriteStar, useFavorites } from "@/components/FavoritesProvider";
import FullscreenReader from "@/components/FullscreenReader";
import { createVoicePlayer, type VoicePlayer } from "@/lib/streaming-voice";
import { useVoice } from "@/lib/use-voice";
import { ttsErrorMessage } from "@/lib/auth-fetch";
import { FAVORITE_CATEGORIES, groupFavorites, isFavoriteCategory } from "@/lib/favorite-categories";

export const Route = createFileRoute("/favoris")({
  staticData: { sitemap: false },
  component: FavoritesPage,
  head: () => ({ meta: [
    { title: "Invincible Voice — Favoris" },
    { name: "description", content: "Retrouvez vos phrases favorites par catégorie : urgence, aides fréquentes, loisirs et divers, pour les afficher ou les lire avec votre voix." },
    { property: "og:title", content: "Invincible Voice — Favoris" },
    { property: "og:description", content: "Vos favoris personnels classés en urgence, aides fréquentes, loisirs et divers." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
});

function FavoritesPage() {
  const favorites = useFavorites();
  const { voice, voiceFailed } = useVoice();
  const [fullscreen, setFullscreen] = useState<{ text: string; rotated: boolean } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerRef = useRef<VoicePlayer | null>(null);
  useEffect(() => () => { playerRef.current?.stop(); }, []);
  const play = async (id: string, sentence: string, mode: "dire" | "ask") => {
    playerRef.current?.stop();
    playerRef.current = null;
    if (playing === id) { setPlaying(null); return; }
    setError(null);
    setPlaying(id);
    // Favorites do not record their language: the on-device voice reads them in French.
    const player = createVoicePlayer({ local: voice?.local ?? false, lang: "fr" });
    playerRef.current = player;
    try {
      await player.play(sentence, () => {
        if (playerRef.current === player) window.__lovableEvents?.track?.("project.phrase_read", { mode });
      });
    } catch (err) {
      if (playerRef.current === player) setError(ttsErrorMessage(err, "La voix n'a pas pu être générée.", "fr"));
    } finally {
      if (playerRef.current === player) { playerRef.current = null; setPlaying(null); }
    }
  };
  return <div className="flex min-h-screen flex-col">
    <AppHeader /><ModeTabs active="favoris" />
    <main className="mx-auto w-full max-w-[1080px] px-5 py-8">
      <h1 className="font-display text-[36px]">Mes favoris</h1>
      <p className="mt-2 text-[19px]">Vos phrases sont conservées sur votre compte. Appuyez à nouveau sur l’étoile pour les retirer.</p>
      <p className="mt-2 text-[19px]">Choisissez la catégorie sous chaque phrase pour la déplacer. Les nouveaux favoris sont rangés dans « Divers ».</p>
      {favorites.pending && !favorites.items.length ? <p role="status" className="mt-8 text-[19px]">Chargement des favoris…</p> : !favorites.error && !favorites.items.length ? <p className="mt-10 text-[22px]">Aucune phrase favorite pour le moment. Ajoutez une étoile à une phrase dans « Je veux te dire » ou « Demandez-moi ».</p> : null}
      {groupFavorites(favorites.items).map((group) => <section key={group.value} aria-labelledby={`category-${group.value}`} className="mt-10">
        <h2 id={`category-${group.value}`} className="font-display text-[28px] sm:text-[32px]">{group.label} <span className="text-[20px]" style={{ color: "var(--muted)" }}>({group.items.length})</span></h2>
        {!group.items.length && !favorites.pending && !favorites.error && <p className="mt-3 text-[18px]" style={{ color: "var(--muted)" }}>Aucune phrase dans cette catégorie.</p>}
        <ul className="mt-4 space-y-6">
        {group.items.map((item) => <li key={item.id} className="rounded-[28px] border-2 p-5 sm:p-7" style={{ background: "var(--white)" }}>
          <p className="mb-3 text-[15px]" style={{ color: "var(--muted)" }}>{item.mode === "ask" ? "Demandez-moi" : "Je veux te dire"}</p>
          <p className="font-display whitespace-pre-wrap break-words text-[28px] leading-snug sm:text-[36px]">{item.sentence}</p>
          <label className="mt-5 flex flex-wrap items-center gap-3 text-[18px]" htmlFor={`favorite-category-${item.id}`}>
            Catégorie
            <select id={`favorite-category-${item.id}`} className="field min-h-[48px] w-full sm:w-auto" value={item.category} disabled={favorites.pending || favorites.error} onChange={(event) => { if (isFavoriteCategory(event.target.value)) favorites.setCategory(item.id, event.target.value); }}>
              {FAVORITE_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
            </select>
          </label>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <FavoriteStar sentence={item.sentence} mode={item.mode === "ask" ? "ask" : "dire"} />
            <button type="button" className="btn btn-secondary" onClick={() => setFullscreen({ text: item.sentence, rotated: false })}>Plein écran</button>
            <button type="button" className="btn btn-secondary" aria-label="Plein écran retourné, pour la personne en face" onClick={() => setFullscreen({ text: item.sentence, rotated: true })}><span className="inline-block rotate-180">Plein écran</span></button>
            <button type="button" className="btn btn-primary" disabled={!voice && !voiceFailed} onClick={() => void play(item.id, item.sentence, item.mode === "ask" ? "ask" : "dire")}>{playing === item.id ? "■ Stop" : "Lire"}</button>
          </div>
        </li>)}
      </ul>
      </section>)}
      {error && <p role="alert" className="mt-4 text-[17px]">{error}</p>}
    </main>
    {fullscreen && <FullscreenReader text={fullscreen.text} startRotated={fullscreen.rotated} onClose={() => setFullscreen(null)} labelClose="Fermer" />}
  </div>;
}