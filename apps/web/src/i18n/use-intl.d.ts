import type { Locale } from "./locale";
import type { Messages as Texts } from "./texts";

// Typed message keys and locales for useTranslations() and useLocale().
declare module "use-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: Texts;
  }
}
