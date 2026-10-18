import { sunsetFooter } from "@/content/sunset";

/** Ink footer: tagline, section links, legal line. */
export default function SunsetFooter() {
  return (
    <footer className="bg-ink text-surface">
      <div className="mx-auto w-full max-w-[1440px] px-6 py-16 lg:px-12 lg:py-20">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-2xl font-extrabold tracking-tight text-surface">
              SOCIQ
            </p>
            <p className="mt-4 max-w-[42ch] text-[15px] leading-relaxed text-surface/70">
              {sunsetFooter.tagline}
            </p>
            <p className="sunset-mono mt-6 inline-flex items-center gap-2 rounded-full border border-surface/15 px-3 py-1.5 text-[11px] font-semibold tracking-[0.1em] text-surface/70 uppercase">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-gold" />
              {sunsetFooter.status}
            </p>
          </div>

          {sunsetFooter.columns.map((column) => (
            <nav key={column.title} aria-label={column.title} className="lg:col-span-2 xl:col-span-2">
              <p className="sunset-mono text-[11px] font-semibold tracking-[0.14em] text-surface/70 uppercase">
                {column.title}
              </p>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={`${column.title}-${link.label}`}>
                    <a
                      href={link.href}
                      className="sx-navlink text-sm text-surface/75 transition-colors hover:text-surface"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-surface/12 pt-8">
          <p className="text-xs text-surface/70">{sunsetFooter.copyright}</p>
          <p className="sunset-serif text-sm italic text-surface/70">
            {sunsetFooter.closing}
          </p>
        </div>
      </div>
    </footer>
  );
}
