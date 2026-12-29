import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Avatar, type AvatarProps } from "./Avatar.tsx";
import { Link } from "./Link.tsx";

export interface PersonLinkRowProps {
  /** The person's page. */
  href: string;
  name: string;
  /** A line under the name, e.g. the club. */
  details?: string | undefined;
  /** The person's ready-made avatar and its belt, as the API gives them; initials without. */
  avatar?: AvatarProps["avatar"];
  avatarBelt?: AvatarProps["avatarBelt"];
  /** A StatusBadge under the details, e.g. of a request that waits. */
  badge?: ReactNode;
}

/**
 * A person in a list of links, e.g. a search result (design-system.md §5): their avatar or
 * initials, the name, a line under it and a chevron. The whole row opens the person's page; the link is the name.
 */
export function PersonLinkRow({
  href,
  name,
  details,
  avatar,
  avatarBelt,
  badge,
}: PersonLinkRowProps) {
  return (
    <div className="relative flex min-h-14 items-center gap-3 py-2">
      <Avatar name={name} tone="solid" avatar={avatar ?? null} avatarBelt={avatarBelt ?? null} />
      <div className="flex min-w-0 flex-1 flex-col wrap-anywhere hyphens-auto">
        <span className="font-bold text-ink">
          <Link variant="card" href={href}>
            {name}
          </Link>
        </span>
        {details !== undefined && <span className="text-meta text-muted">{details}</span>}
        {badge}
      </div>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
    </div>
  );
}
