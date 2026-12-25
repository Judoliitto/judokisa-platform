import { Link } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";

/** The page shown in place of one that isn't there or failed. */
export function ErrorPage({ title, text }: { title: string; text: string }) {
  const t = useTranslations("error");
  const locale = useLocale();
  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 lg:px-10">
      <title>{title}</title>
      <h1 className="text-section font-bold text-navy-600 uppercase italic">{title}</h1>
      <p>{text}</p>
      <p>
        <Link href={pathInLocale("/", locale)}>{t("backHome")}</Link>
      </p>
    </div>
  );
}

/** The ordinary "Sivua ei löytynyt", for a page that learns it in the browser. */
export function NotFoundPage() {
  const t = useTranslations("error");
  return <ErrorPage title={t("notFoundTitle")} text={t("notFoundText")} />;
}
