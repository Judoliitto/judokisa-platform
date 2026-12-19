import { useTranslations } from "use-intl";

// Front page placeholder inside the page shell. The calendar comes in slice 1 (#8).
export default function Home() {
  const t = useTranslations();

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 lg:px-10">
      <title>{t("home.title")}</title>
      <h1 className="text-display font-extrabold text-navy-600 uppercase italic">
        {t("home.heading")}
      </h1>
      <p className="text-muted">{t("home.intro")}</p>
    </div>
  );
}
