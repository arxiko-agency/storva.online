import { Eyebrow } from "./brand";
import { Reveal } from "./reveal";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** Terms / Privacy pages in the official STORVA white & forest-green design. */
export function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: [string, string][];
}) {
  return (
    <div id="top" className="min-h-screen bg-white text-[#051F20]">
      <SiteHeader />
      <main>
        <section className="relative overflow-hidden bg-hero px-5 pb-14 pt-14 sm:pb-20 sm:pt-20">
          <div className="absolute inset-0 bg-grid mask-fade-b" aria-hidden />
          <div className="relative mx-auto max-w-3xl text-center">
            <Eyebrow>{eyebrow}</Eyebrow>
            <h1 className="mt-5 text-[2.4rem] font-bold leading-[1.06] text-[#051F20] sm:text-6xl">{title}</h1>
            <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-[#235347]">{intro}</p>
          </div>
        </section>
        <section className="px-5 pb-20 sm:pb-28">
          <div className="mx-auto grid max-w-3xl gap-4">
            {sections.map(([h, p]) => (
              <Reveal
                key={h}
                className="rounded-3xl border border-[#163832]/12 bg-white p-6 shadow-soft transition-colors hover:border-[#8EB69B]/60 sm:p-8"
              >
                <h2 className="text-xl font-semibold text-[#051F20] sm:text-2xl">{h}</h2>
                <p className="mt-3 leading-relaxed text-[#235347]">{p}</p>
              </Reveal>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
