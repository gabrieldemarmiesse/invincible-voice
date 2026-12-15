import { createFileRoute, Link } from "@tanstack/react-router";
import { AppHeader } from "@/components/Brand";
import { AiApiGuide } from "@/components/AiApiHelp";
import askScreenshot from "@/assets/guide/demandez-moi.png";
import direScreenshot from "@/assets/guide/dire.png";
import fullscreenScreenshot from "@/assets/guide/plein-ecran-retourne.png";

export const Route = createFileRoute("/guide")({
  staticData: { sitemap: true },
  component: GuidePage,
  head: () => ({
    meta: [
      { title: "Invincible Voice — Guide d'utilisation" },
      {
        name: "description",
        content:
          "Apprenez à connecter votre IA, préparer une phrase, utiliser votre voix, afficher un texte en plein écran et conserver vos phrases favorites avec Invincible Voice.",
      },
      { property: "og:title", content: "Invincible Voice — Guide d'utilisation" },
      {
        property: "og:description",
        content: "Le guide d'Invincible Voice : questions, phrases, voix, plein écran et favoris personnels.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Marker = { number: number; x: string; y: string };

function PhoneIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" strokeLinecap="round" />
    </svg>
  );
}

function TabletIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" strokeLinecap="round" />
    </svg>
  );
}

function ComputerIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M7 20.5h10" strokeLinecap="round" />
    </svg>
  );
}

function DeviceBand() {
  const items = [
    { icon: <PhoneIcon />, label: "Téléphone" },
    { icon: <TabletIcon />, label: "Tablette" },
    { icon: <ComputerIcon />, label: "Ordinateur" },
  ];
  return (
    <section
      className="mt-8 rounded-[24px] border-[3px] px-5 py-5 sm:px-7"
      style={{ background: "var(--ink)", borderColor: "var(--ink)" }}
      aria-label="Fonctionne sur téléphone, tablette et ordinateur"
    >
      <p className="font-display text-center text-[22px] leading-snug sm:text-[28px]" style={{ color: "var(--paper)" }}>
        Fonctionne sur téléphone, tablette et ordinateur
      </p>
      <ul className="mt-4 flex flex-wrap items-center justify-center gap-3 sm:gap-4">
        {items.map((item) => (
          <li
            key={item.label}
            className="font-display inline-flex min-h-[46px] items-center gap-2.5 rounded-full px-5 text-[16px] sm:text-[18px]"
            style={{ background: "var(--paper)", color: "var(--ink)" }}
          >
            {item.icon}
            {item.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

function NumberBadge({ number, small = false }: { number: number; small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 font-display ${
        small ? "h-8 w-8 text-[15px]" : "h-9 w-9 text-[17px] sm:h-11 sm:w-11 sm:text-[20px]"
      }`}
      style={{ background: "var(--ink)", color: "var(--paper)", borderColor: "var(--paper)" }}
      aria-hidden="true"
    >
      {number}
    </span>
  );
}

function MicIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
    </svg>
  );
}

function MicNotice({ text }: { text: string }) {
  return (
    <div
      className="mt-6 flex items-center gap-4 rounded-[24px] border-[3px] px-5 py-4 sm:px-6"
      style={{ background: "var(--ask)", borderColor: "var(--ask)", color: "var(--white)" }}
    >
      <span className="shrink-0"><MicIcon /></span>
      <p className="font-display text-[19px] leading-snug sm:text-[22px]">{text}</p>
    </div>
  );
}

function IllustratedStep({
  number,
  title,
  description,
  image,
  alt,
  markers,
  tips,
  accent,
  notice,
}: {
  number: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  markers: Marker[];
  tips: string[];
  accent: string;
  notice?: string;
}) {
  return (
    <section className="mt-16" aria-labelledby={`guide-step-${number}`}>
      <div className="flex items-start gap-4">
        <span className="font-display pt-1 text-[28px] leading-none" style={{ color: accent }}>
          {number}
        </span>
        <div>
          <h2 id={`guide-step-${number}`} className="font-display text-[30px] leading-tight sm:text-[40px]">
            {title}
          </h2>
          <p className="mt-3 max-w-[780px] text-[18px] leading-relaxed" style={{ color: "var(--muted)" }}>
            {description}
          </p>
        </div>
      </div>

      {notice ? <MicNotice text={notice} /> : null}

      <figure className="mt-7">
        <div className="relative overflow-hidden rounded-[24px] border-[3px]" style={{ background: "var(--white)" }}>
          <img src={image} alt={alt} className="block h-auto w-full" loading="lazy" />
          {markers.map((marker) => (
            <span
              key={marker.number}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: marker.x, top: marker.y }}
            >
              <NumberBadge number={marker.number} />
            </span>
          ))}
        </div>
        <figcaption>
          <ol className="mt-5 grid gap-4 md:grid-cols-3">
            {tips.map((tip, index) => (
              <li key={tip} className="flex items-start gap-3 text-[17px] leading-relaxed">
                <NumberBadge number={index + 1} small />
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </figcaption>
      </figure>
    </section>
  );
}

function GuidePage() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto w-full max-w-[1080px] px-5 pb-16 pt-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-[760px]">
            <p className="text-[14px] font-semibold uppercase tracking-[0.18em]" style={{ color: "var(--say)" }}>
              Guide d'utilisation
            </p>
            <h1 className="font-display mt-3 text-[44px] leading-[1.05] sm:text-[64px]">
              Comment utiliser Invincible Voice
            </h1>
            <p className="mt-5 text-[20px] leading-relaxed" style={{ color: "var(--muted)" }}>
              Deux modes pour communiquer : répondre à une question ou préparer une phrase à dire.
              Retrouvez aussi vos phrases préférées dans l’onglet Favoris. Suivez les repères numérotés sur les captures d'écran.
            </p>
          </div>
          <a href="/guide-invincible-voice.pdf?v=20261212-favoris" download="guide-invincible-voice.pdf" className="btn btn-secondary">
            Télécharger le PDF
          </a>
        </div>

        <DeviceBand />

        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/ask" className="btn btn-ask">Essayer Demandez-moi</Link>
          <Link to="/dire" className="btn btn-say">Essayer Je veux te dire</Link>
          <Link to="/favoris" className="btn btn-secondary">Ouvrir mes favoris</Link>
        </div>

        <IllustratedStep
          number="01"
          title="Demandez-moi : posez votre question"
          description="Écrivez ou dictez une question. Invincible Voice répond à la première personne, en utilisant la présentation et les documents enregistrés dans vos paramètres."
          notice="Touchez le micro : Invincible Voice écoute votre interlocuteur"
          image={askScreenshot}
          alt="Capture du mode Demandez-moi avec une question, une réponse bleue et les boutons d'action."
          accent="var(--ask)"
          markers={[
            { number: 1, x: "91%", y: "20%" },
            { number: 2, x: "50%", y: "89%" },
            { number: 3, x: "92%", y: "55%" },
          ]}
          tips={[
            "Choisissez le français ou l'anglais, puis une réponse brève ou longue.",
            "Écrivez votre question, utilisez un exemple ou dictez-la avec le micro, puis envoyez.",
            "La réponse apparaît en bleu : modifiez-la, écoutez-la, affichez-la en plein écran ou touchez l’étoile pour la garder en favori.",
          ]}
        />

        <IllustratedStep
          number="02"
          title="Je veux te dire : préparez une phrase"
          description="Ce mode vous aide à faire une demande ou à exprimer un besoin. Vous gardez toujours la possibilité de modifier la phrase avant de la lire."
          image={direScreenshot}
          alt="Capture du mode Je veux te dire avec une phrase orange et les boutons Plein écran, Éditer et Lire."
          accent="var(--say)"
          markers={[
            { number: 1, x: "92%", y: "20%" },
            { number: 2, x: "50%", y: "89%" },
            { number: 3, x: "94%", y: "52%" },
          ]}
          tips={[
            "Tel quel conserve exactement vos mots. Améliorer formule une phrase à partir de mots-clés.",
            "Écrivez vos mots ou votre phrase dans le champ du bas, puis touchez Générer.",
            "Vérifiez la phrase orange, modifiez-la si nécessaire, puis touchez Lire pour utiliser votre voix. L’étoile permet de la garder en favori.",
          ]}
        />

        <IllustratedStep
          number="03"
          title="Affichez le texte pour communiquer"
          description="Plein écran affiche le texte dans votre sens de lecture. Le bouton dont le nom est écrit à l'envers retourne le texte pour la personne assise en face de vous."
          image={fullscreenScreenshot}
          alt="Capture du plein écran retourné avec le texte à l'envers et les commandes de taille en haut."
          accent="var(--ink)"
          markers={[
            { number: 1, x: "76%", y: "5%" },
            { number: 2, x: "50%", y: "52%" },
          ]}
          tips={[
            "Agrandissez ou réduisez le texte avec A+ et A−. La flèche change son orientation ; Fermer quitte l'affichage.",
            "Le texte retourné à 180° se lit facilement depuis l'autre côté de la table.",
          ]}
        />

        <section className="mt-16 rounded-[28px] border-[3px] p-6 sm:p-8" aria-labelledby="guide-ai">
          <div className="flex items-start gap-4">
            <span className="font-display pt-1 text-[28px] leading-none" style={{ color: "var(--ask)" }}>04</span>
            <div>
              <h2 id="guide-ai" className="font-display text-[30px] leading-tight sm:text-[40px]">
                Connectez votre intelligence artificielle
              </h2>
              <p className="mt-3 max-w-[760px] text-[18px] leading-relaxed" style={{ color: "var(--muted)" }}>
                Pour générer les réponses et les phrases, choisissez un service et utilisez votre propre clé API.
                Chaque compte conserve ses réglages et paie sa propre utilisation selon les tarifs du service choisi.
              </p>
            </div>
          </div>
          <div className="mt-6"><AiApiGuide /></div>
          <Link to="/parametres" className="btn btn-primary mt-6">Connecter mon IA</Link>
        </section>

        <section className="mt-16 rounded-[28px] border-[3px] p-6 sm:p-8" aria-labelledby="guide-settings">
          <p className="font-display text-[28px]" style={{ color: "var(--say)" }}>05</p>
          <h2 id="guide-settings" className="font-display mt-2 text-[30px] sm:text-[40px]">
            Personnalisez votre espace
          </h2>
          <p className="mt-3 max-w-[760px] text-[18px] leading-relaxed" style={{ color: "var(--muted)" }}>
            Votre compte Google retrouve vos réglages personnels. Dans Paramètres, ajoutez votre présentation,
            votre voix et vos documents, puis cliquez sur Enregistrer.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              ["Votre présentation", "Indiquez qui vous êtes pour obtenir des réponses à la première personne."],
              ["Votre voix", "Le premier service, Pocket TTS de Kyutai, est choisi par défaut : sans clé, le bouton Lire parle gratuitement sur votre appareil. La première lecture dans une langue télécharge environ 220 Mo, puis la voix fonctionne même sans connexion. Vous pouvez y créer votre propre voix avec 10 à 30 secondes d’enregistrement, qui reste sur l’appareil. Pour une voix en ligne, choisissez ElevenLabs ou Kyutai (Gradium) et renseignez votre clé et la voix utilisée ; avec Gradium, créez gratuitement votre voix avec un extrait de 10 secondes sur studio.gradium.ai."],
              ["Vos documents", "Ajoutez des fichiers PDF, Word ou texte pour enrichir les réponses."],
            ].map(([title, text]) => (
              <div key={title} className="rounded-2xl p-5" style={{ background: "var(--white)" }}>
                <h3 className="font-display text-[21px]">{title}</h3>
                <p className="mt-2 text-[16px] leading-relaxed" style={{ color: "var(--muted)" }}>{text}</p>
              </div>
            ))}
          </div>
          <Link to="/parametres" className="btn btn-primary mt-6">Ouvrir les paramètres</Link>
        </section>

        <section className="mt-16 rounded-[28px] border-[3px] p-6 sm:p-8" aria-labelledby="guide-favorites">
          <p className="font-display text-[28px]" style={{ color: "var(--say)" }}>06</p>
          <h2 id="guide-favorites" className="font-display mt-2 text-[30px] sm:text-[40px]">
            Gardez vos phrases en favoris
          </h2>
          <p className="mt-3 max-w-[760px] text-[18px] leading-relaxed" style={{ color: "var(--muted)" }}>
            Une phrase utile au quotidien ? Gardez-la pour la retrouver sans avoir à la générer à nouveau.
            Les favoris regroupent vos phrases des deux modes, y compris celles saisies en mode Tel quel.
          </p>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              ["Ajoutez une étoile", "Après l’affichage de la phrase dans Je veux te dire ou de la réponse dans Demandez-moi, touchez l’étoile vide. Elle devient pleine : la phrase est enregistrée."],
              ["Retrouvez vos favoris", "Ouvrez l’onglet Favoris en haut de l’écran. Vos phrases y sont regroupées : vous pouvez les lire avec votre voix ou les afficher en plein écran, normal ou retourné."],
              ["Retirez une phrase", "Touchez à nouveau l’étoile pleine, dans l’onglet Favoris ou sur la phrase d’origine. La phrase quitte les favoris, sans effacer celle affichée dans la conversation."],
            ].map(([title, text], index) => (
              <li key={title} className="rounded-2xl p-5" style={{ background: "var(--white)" }}>
                <NumberBadge number={index + 1} small />
                <h3 className="font-display mt-3 text-[21px]">{title}</h3>
                <p className="mt-2 text-[17px] leading-relaxed" style={{ color: "var(--muted)" }}>{text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-[18px] leading-relaxed">
            Vos favoris sont personnels et conservés sur votre compte Google, même après avoir fermé ou rechargé la page.
            Sur un autre appareil, connectez-vous avec le même compte pour les retrouver.
          </p>
          <p className="mt-3 text-[17px] leading-relaxed" style={{ color: "var(--muted)" }}>
            Vous pouvez aussi sélectionner une phrase de l’historique dans Je veux te dire pour l’afficher, l’éditer, puis lui ajouter une étoile.
            Le favori conserve le texte au moment où vous l’ajoutez ; une modification ultérieure de la phrase d’origine ne change pas ce favori.
          </p>
          <Link to="/favoris" className="btn btn-primary mt-6">Retrouver mes phrases favorites</Link>
        </section>
      </main>
    </div>
  );
}
