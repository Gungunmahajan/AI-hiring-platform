// The top of the JD Builder pages: a plain left-aligned title and one line under it, like every other HR page.
export function BuilderHero({ title = "JD Builder", sub }: { eyebrow?: string; title?: string; sub?: string }) {
  return (
    <div className="mx-auto mb-6 mt-8 max-w-4xl">
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {sub && <p className="mt-1 text-sm text-ink/60">{sub}</p>}
    </div>
  );
}
