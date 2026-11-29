// D238: the three-step «how it works» of the public home page (anchor #how, kept for existing links).
import { FileSearch, UploadCloud, Wand2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { Container, SectionHeading } from "@/features/public/ui";

const STEPS = [
  { key: "upload", icon: UploadCloud },
  { key: "analyze", icon: FileSearch },
  { key: "fix", icon: Wand2 },
] as const;

export function HowItWorks() {
  const { t, formatNumber } = useI18n();
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-20 bg-cream py-20 sm:py-24">
      <Container>
        <SectionHeading
          id="how-title"
          eyebrow={t("web.how.eyebrow")}
          title={t("web.how.title")}
          body={t("web.how.body")}
        />
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li
              key={s.key}
              className="flex flex-col gap-4 rounded-[24px] bg-white p-7 ring-1 ring-forest/10"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-forest text-gold">
                  <s.icon aria-hidden="true" className="size-5" />
                </span>
                <span className="text-sm font-bold text-forest/50 tabular-nums">
                  {formatNumber(i + 1)}
                </span>
              </div>
              <h3 className="font-display text-xl font-bold text-forest ltr:font-sans">
                {t(`web.how.${s.key}.title`)}
              </h3>
              <p className="text-forest/75">{t(`web.how.${s.key}.body`)}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
