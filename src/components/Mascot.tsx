/** Noli, la mascotte de Nolio. */
const SRC = {
  happy: "/brand/noli-happy.webp",
  thinking: "/brand/noli-thinking.webp",
  calm: "/brand/noli-zen.webp",
  hero: "/brand/noli.webp",
  blink: "/brand/noli-blink.webp",
  hello: "/brand/noli-hello.webp",
  sleepy: "/brand/noli-sleepy.webp",
  worried: "/brand/noli-worried.webp",
} as const;

export function Mascot({ mood, className = "" }: { mood: keyof typeof SRC; className?: string }) {
  return <img src={SRC[mood]} alt="" className={`object-contain ${className}`} draggable={false} />;
}

export function EmptyState({
  mood = "calm",
  title,
  children,
}: {
  mood?: keyof typeof SRC;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-8 text-center">
      <Mascot mood={mood} className="mb-3 h-32" />
      <h3 className="font-semibold">{title}</h3>
      {children && <div className="mt-2 text-sm text-ink-muted">{children}</div>}
    </div>
  );
}

/**
 * Logo texte « nolio » : l'image sert de masque et prend la couleur « forest » du thème
 * (vert foncé en clair, vert pâle en sombre).
 */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="nolio"
      className={`aspect-[600/225] bg-forest ${className}`}
      style={{ mask: "url(/brand/wordmark.png) center / contain no-repeat", WebkitMask: "url(/brand/wordmark.png) center / contain no-repeat" }}
    />
  );
}
