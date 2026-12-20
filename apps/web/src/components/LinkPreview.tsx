import { useLocale, useTranslations } from "use-intl";

// Link previews (features/competitions.md BR-CMP-028): the page title, description and Open
// Graph tags, so a link shared in a chat or on social media shows the page's name and what it
// is about. React hoists these elements into <head>. Rendered only on public pages.

const OG_LOCALE = { fi: "fi_FI", en: "en_GB" } as const;

export interface LinkPreviewProps {
  /** The browser tab's title, e.g. "Tampereen Talvijudo 2026 – Judokisa". */
  title: string;
  /** The preview's heading; the title by default. */
  heading?: string;
  /** One or two sentences: what, when and where. */
  description: string;
}

export function LinkPreview({ title, heading, description }: LinkPreviewProps) {
  const t = useTranslations("common");
  const locale = useLocale();
  const other = locale === "fi" ? "en" : "fi";
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={t("siteName")} />
      <meta property="og:title" content={heading ?? title} />
      <meta property="og:description" content={description} />
      <meta property="og:locale" content={OG_LOCALE[locale]} />
      <meta property="og:locale:alternate" content={OG_LOCALE[other]} />
      <meta name="twitter:card" content="summary" />
    </>
  );
}
