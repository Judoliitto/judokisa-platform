import { useId, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { cx } from "./classes.ts";
import { Dialog } from "./Dialog.tsx";
import { ChevronRight, LogOut } from "./icons.ts";
import { Link } from "./Link.tsx";
import {
  visibleLinks,
  type NavigationLabels,
  type NavigationLanguage,
  type NavigationLink,
  type NavigationSession,
} from "./navigation.ts";

export interface ValikkoSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  links: readonly NavigationLink[];
  /** The address of the page shown now, marked with aria-current="page". */
  currentHref?: string | undefined;
  session?: NavigationSession | undefined;
  language?: NavigationLanguage | undefined;
  labels: NavigationLabels;
  /**
   * Opened while the bottom bar is hidden: the bar's links, Kilpailut, Haku and Omat, are
   * listed too, so that every link stays reachable (BR-UI-011).
   */
  includeBarLinks?: boolean;
}

function Row({
  href,
  isCurrent,
  children,
}: {
  href: string;
  isCurrent: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <Link variant="row" href={href} {...(isCurrent ? { "aria-current": "page" as const } : {})}>
        <span className="min-w-0 wrap-break-word hyphens-auto">{children}</span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
      </Link>
    </li>
  );
}

const HEADING = "px-5 pt-4 pb-1 text-label font-bold tracking-wide text-muted uppercase";

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <p id={id} className={HEADING}>
        {title}
      </p>
      <ul aria-labelledby={id}>{children}</ul>
    </>
  );
}

const SEGMENT = "unskew-control inline-flex min-h-11 items-center px-4 font-bold";

/** The language switch: the page's language filled, the other a link to this page in it. */
function Languages({ label, language }: { label: string; language: NavigationLanguage }) {
  const id = useId();
  const { current, other } = language;
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"
    >
      <span id={id} className="text-label font-bold tracking-wide text-muted uppercase">
        {label}
      </span>
      <span className="skew-control inline-flex border-outline border-navy-600">
        <span
          lang={current.lang}
          aria-current="true"
          className="inline-flex bg-navy-600 text-on-navy"
        >
          <span className={SEGMENT}>{current.label}</span>
        </span>
        <span className={SEGMENT}>
          <Link variant="standalone" href={other.href} lang={other.lang} hrefLang={other.lang}>
            {other.label}
          </Link>
        </span>
      </span>
    </div>
  );
}

/**
 * Valikko: the links that are not in the bottom bar, the tasks, the language and sign-out or sign-in, in
 * Dialog's phone sheet (design-system.md §5.3). Focus stays inside, Escape closes it and focus
 * returns to the button that opened it (BR-UI-013).
 */
export function ValikkoSheet({
  isOpen,
  onOpenChange,
  links,
  currentHref,
  session,
  language,
  labels,
  includeBarLinks = false,
}: ValikkoSheetProps) {
  const visible = visibleLinks(links, session);
  const signedIn = session?.state === "signedIn" ? session : undefined;
  const personal = signedIn
    ? visible.filter((link) => link.section === "personal" && (includeBarLinks || !link.main))
    : [];
  // The bar's links come first when the bar is hidden. Signed out, Omat is in no group of its own.
  const barLinks = includeBarLinks
    ? visible.filter((link) => link.main && !(signedIn && link.section === "personal"))
    : [];
  const general = [
    ...barLinks,
    ...visible.filter((link) => link.section === "competitions" && !link.main),
  ];
  const tasks = signedIn?.tasks ?? [];
  const taskLinks = visible.filter((link) => link.section === "tasks");
  const rows = (group: readonly NavigationLink[]) =>
    group.map((link) => (
      <Row key={link.href} href={link.href} isCurrent={link.href === currentHref}>
        {link.label}
      </Row>
    ));

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={labels.menu}
      closeLabel={labels.closeMenu}
      uppercaseTitle
    >
      {/* Closes on the way to a followed link: the frame stays when the page changes. */}
      <div
        className="-mx-5 -my-4 flex flex-col pb-safe lg:-mx-6"
        onClickCapture={(event) => {
          if ((event.target as Element).closest("a")) onOpenChange(false);
        }}
      >
        <ul>{rows(general)}</ul>
        {signedIn && <Group title={signedIn.name}>{rows(personal)}</Group>}
        {tasks.length || taskLinks.length ? (
          <Group title={labels.tasks}>
            {tasks.map((task) => (
              <Row key={task.href} href={task.href} isCurrent={task.href === currentHref}>
                <span className="block">{task.label}</span>
                <span className="block text-meta font-regular text-muted">{task.detail}</span>
              </Row>
            ))}
            {rows(taskLinks)}
          </Group>
        ) : null}
        {language && <Languages label={labels.language} language={language} />}
        {signedIn && (
          <AriaButton
            onPress={() => {
              onOpenChange(false);
              signedIn.onSignOut();
            }}
            className={cx(
              "flex min-h-12 cursor-pointer items-center gap-3 px-5 text-left font-semibold",
              "data-hovered:bg-surface data-focus-visible:-outline-offset-2",
            )}
          >
            <LogOut aria-hidden="true" className="size-5" />
            {labels.signOut}
          </AriaButton>
        )}
        {session?.state === "signedOut" && (
          <div className="flex flex-wrap gap-3 p-5">
            <Link variant="primary" href={session.signInHref}>
              <span className="unskew-control">{labels.signIn}</span>
            </Link>
            {session.createAccountHref && (
              <Link variant="button" href={session.createAccountHref}>
                {labels.createAccount}
              </Link>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
