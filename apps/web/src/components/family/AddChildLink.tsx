// "+ Lisää lapsi" as a link to the form (features/delegations.md §5). Whether to offer it is the
// API's answer (canAddChild), asked by the page.
import { Link } from "@judokisa/ui";
import { useTranslations } from "use-intl";

export function AddChildLink({
  href,
  variant = "primary",
  chosen,
  accountId,
}: {
  href: string;
  variant?: "primary" | "button";
  /** On the registration form: the persons chosen so far, to have them chosen on return. */
  chosen?: readonly string[];
  accountId?: string;
}) {
  const t = useTranslations("addChild");
  const text = (
    <>
      <span aria-hidden="true">+ </span>
      {t("title")}
    </>
  );
  return (
    <div className="flex flex-col items-start px-1">
      <Link
        variant={variant}
        href={href}
        routerOptions={accountId === undefined ? {} : { state: { accountId, chosen } }}
      >
        {/* One element: the link is a flex box, which would drop the space after "+". */}
        <span className={variant === "primary" ? "unskew-control" : undefined}>{text}</span>
      </Link>
    </div>
  );
}
