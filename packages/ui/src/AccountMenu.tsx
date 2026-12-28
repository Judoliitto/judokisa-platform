import type { ComponentProps } from "react";
import {
  Button as AriaButton,
  Header,
  Menu as AriaMenu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
} from "react-aria-components";
import { Avatar } from "./Avatar.tsx";
import { cx } from "./classes.ts";
import { ChevronDown, LogOut } from "./icons.ts";
import {
  visibleLinks,
  type NavigationLabels,
  type NavigationLink,
  type NavigationSession,
} from "./navigation.ts";

export interface AccountMenuProps {
  links: readonly NavigationLink[];
  /** The address of the page shown now, marked with aria-current="page". */
  currentHref?: string | undefined;
  session: Extract<NavigationSession, { state: "signedIn" }>;
  labels: Pick<NavigationLabels, "tasks" | "signOut">;
}

const ITEM =
  "flex min-h-12 cursor-pointer items-center gap-3 border-b border-line px-5 py-2 font-semibold text-ink no-underline outline-hidden data-focused:bg-surface data-focus-visible:focus-ring data-focus-visible:-outline-offset-2";
const CURRENT = "bg-sky-50 text-navy-600 shadow-current data-focused:bg-sky-50";

/**
 * The web header's account button and its menu: the name and role, the personal links (not Omat,
 * which is in the header), the tasks and sign-out (design-system.md §5.3). React Aria's menu: arrow keys move, Enter chooses,
 * Escape closes and focus returns to the button (BR-UI-013).
 */
export function AccountMenu({ links, currentHref, session, labels }: AccountMenuProps) {
  const visible = visibleLinks(links, session);
  const personal = visible.filter((link) => link.section === "personal" && !link.main);
  const taskLinks = visible.filter((link) => link.section === "tasks");
  const item = (href: string, textValue: string) => ({
    id: href,
    href,
    textValue,
    // React Aria's item drops aria-current, so the element is drawn here.
    ...(href === currentHref && {
      render: (props: ComponentProps<"a"> | ComponentProps<"div">) => (
        <a {...(props as ComponentProps<"a">)} aria-current="page" />
      ),
    }),
    className: cx(ITEM, href === currentHref && CURRENT),
  });

  return (
    <MenuTrigger>
      <AriaButton className="flex min-h-11 w-full cursor-pointer items-center justify-end gap-2 border-b-4 border-transparent font-bold text-on-navy data-hovered:border-sky-300 data-pressed:border-sky-500 aria-expanded:border-sky-500">
        <Avatar
          name={session.name}
          {...(session.picture ? { src: session.picture } : {})}
          size="sm"
          tone="on-navy"
        />
        {/* Only the picture where the header has no room for the name, which is still the
            button's accessible name. */}
        <span className="min-w-0 flex-1 text-left wrap-break-word hyphens-auto @max-account-name:sr-only">
          {session.name}
        </span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
      </AriaButton>
      <Popover
        placement="bottom end"
        className="z-20 flex w-dialog max-w-phone flex-col overflow-auto rounded-sm bg-bg font-body text-body text-ink shadow-menu"
      >
        <div className="border-b border-line px-5 py-4">
          <p className="font-bold wrap-break-word">{session.name}</p>
          {session.role && <p className="text-meta text-muted">{session.role}</p>}
        </div>
        <AriaMenu className="outline-hidden">
          {personal.map((link) => (
            <MenuItem key={link.href} {...item(link.href, link.label)}>
              {link.label}
            </MenuItem>
          ))}
          {session.tasks?.length || taskLinks.length ? (
            <MenuSection>
              <Header className="px-5 pt-3 pb-1 text-label font-bold tracking-wide text-muted uppercase">
                {labels.tasks}
              </Header>
              {session.tasks?.map((task) => (
                <MenuItem key={task.href} {...item(task.href, task.label)}>
                  <span className="min-w-0">
                    <span className="block">{task.label}</span>
                    <span className="block text-meta font-regular text-muted">{task.detail}</span>
                  </span>
                </MenuItem>
              ))}
              {taskLinks.map((link) => (
                <MenuItem key={link.href} {...item(link.href, link.label)}>
                  {link.label}
                </MenuItem>
              ))}
            </MenuSection>
          ) : null}
          <MenuItem id="sign-out" onAction={session.onSignOut} className={ITEM}>
            <LogOut aria-hidden="true" className="size-5" />
            {labels.signOut}
          </MenuItem>
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  );
}
