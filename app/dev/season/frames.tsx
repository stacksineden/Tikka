"use client";

export function SeasonFrames({ slug, styles }: { slug: string; styles: { id: string; name: string }[] }) {
  return (
    <div className="flex flex-wrap gap-6 p-6">
      {styles.map((s) => (
        <figure key={s.id} className="grid gap-2">
          <figcaption className="text-title">{s.name}</figcaption>
          <iframe
            title={s.name}
            src={`/${slug}?preview=${s.id}`}
            width={375}
            height={760}
            className="rounded-card border border-line"
            onLoad={(e) => e.currentTarget.contentDocument?.documentElement.setAttribute("data-greet", "christmas")}
          />
        </figure>
      ))}
    </div>
  );
}
