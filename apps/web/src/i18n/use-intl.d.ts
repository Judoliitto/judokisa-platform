import type { Locale, MESSAGES } from "./locale";

// Typed message keys and locales for useTranslations() and useLocale().
declare module "use-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: (typeof MESSAGES)["fi"];
  }
}
