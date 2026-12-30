import { Children, useId, type ReactNode } from "react";
import { Avatar } from "./Avatar.tsx";
import { Link } from "./Link.tsx";
import { LiveRegion } from "./Notice.tsx";

export interface PersonCardLink {
  href: string;
  /** The visible text, e.g. "Ilmoittautumiset". */
  label: string;
  /** Names the link for its person, e.g. "Ilmoittautumiset: Eetu Lehtinen". Starts with `label`. */
  accessibleName?: string | undefined;
}

export interface PersonCardProps {
  name: string;
  /** A line under the name, e.g. "s. 14.3.2017 · Vantaan Jukara · 6. kyu". */
  details?: string | undefined;
  /** The link type or the request's state: a StatusBadge chip. */
  badge?: ReactNode;
  /** The heading level of the name, by where the card sits. Default 2. */
  headingLevel?: 2 | 3;
  /** Where to go from this person, e.g. their registrations and profile. */
  links?: readonly PersonCardLink[];
  /** PersonCardSections: the login, an invitation or a request. */
  children?: ReactNode;
  /** A quiet action, last on the card, e.g. a `text` Button to step down. */
  footer?: ReactNode;
}

/** A person the user is or acts for (design-system.md §5; delegations.md §5 "My people"). */
export function PersonCard({
  name,
  details,
  badge,
  headingLevel = 2,
  links = [],
  children,
  footer,
}: PersonCardProps) {
  const headingId = useId();
  const Heading = `h${String(headingLevel)}` as "h2" | "h3";
  return (
    <article
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-bg p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={name} tone="solid" />
        {/* The badge moves below when large text leaves no room beside the name (BR-UI-008). */}
        <div className="flex min-w-0 flex-1 basis-20 flex-col wrap-anywhere hyphens-auto">
          <Heading id={headingId} className="text-card-title font-extrabold text-ink italic">
            {name}
          </Heading>
          {details !== undefined && <p className="text-meta text-muted">{details}</p>}
        </div>
        {badge}
      </div>
      {children}
      {links.length > 0 && (
        <ul className="flex flex-wrap gap-x-5 border-t border-line pt-1">
          {links.map((link) => (
            <li key={link.href} className="min-w-0">
              <Link
                variant="action"
                href={link.href}
                {...(link.accessibleName !== undefined && { "aria-label": link.accessibleName })}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {footer !== undefined && footer !== false && <div className="flex">{footer}</div>}
    </article>
  );
}

export interface PersonCardSectionProps {
  /** What has just happened here, e.g. "Uusi kutsu on tehty.". Announced when it appears. */
  message?: string | undefined;
  /** E.g. a "Kutsu odottaa" StatusBadge chip. */
  status?: ReactNode;
  /** The text, e.g. "Ei omaa tunnusta.". */
  children?: ReactNode;
  /** An email address: the account's, or the one invited. */
  address?: string | undefined;
  /** A muted line after that, e.g. until when a request is open. */
  note?: ReactNode;
  /** Buttons, each named for the person, e.g. aria-label "Peru kutsu: Eetu". */
  actions?: ReactNode;
}

/** One part of a PersonCard, under a rule: the login, an invitation or a request. */
export function PersonCardSection({
  message,
  status,
  children,
  address,
  note,
  actions,
}: PersonCardSectionProps) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 border-t border-line pt-3 text-meta wrap-anywhere hyphens-auto">
      {message !== undefined && (
        <LiveRegion role="status">
          <p className="rounded-sm bg-success-bg px-3 py-2 font-semibold text-success-fg">
            {message}
          </p>
        </LiveRegion>
      )}
      {status}
      {children !== undefined && <div>{children}</div>}
      {address !== undefined && <p className="font-bold text-ink">{address}</p>}
      {note !== undefined && <p className="text-muted">{note}</p>}
      {actions !== undefined && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

/** PersonCards as a list: one across on the phone, two from md, three from lg. */
export function PersonCardGrid({ children }: { children: ReactNode }) {
  return (
    <ul className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
      {Children.map(children, (child) =>
        child === null || child === false ? null : <li className="min-w-0">{child}</li>,
      )}
    </ul>
  );
}
