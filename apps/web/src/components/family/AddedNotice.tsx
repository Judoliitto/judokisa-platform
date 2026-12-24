// What adding a child came to, on the page the user returns to (features/delegations.md §5,
// "Created" and "Possible existing record"). A request says nothing about who or what was found
// (BR-ID-031). It takes the focus, as the page was opened by sending the form.
import { useEffect, useRef } from "react";
import { Notice } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import type { Added } from "../../lib/add-child";

export function AddedNotice({
  added: { outcome, name },
  isRegistering = false,
}: {
  added: Added;
  /** On the registration form: a child asked for can't be registered yet. */
  isRegistering?: boolean;
}) {
  const t = useTranslations("addChild");
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Not scrolled to: the navigation has put the page at its top.
    element.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={element} tabIndex={-1}>
      <Notice tone="info" size="compact" isLive title={t(`${outcome}.title`, { name })}>
        {t(`${outcome}.text`)}
        {isRegistering && outcome === "requested" && ` ${t("requested.notYet")}`}
      </Notice>
    </div>
  );
}
