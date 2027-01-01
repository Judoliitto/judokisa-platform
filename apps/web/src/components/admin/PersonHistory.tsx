// The person's change history (features/admin.md BR-ADM-014). It is mounted once the person has
// been read, so that reading it is part of the same opening and no second one is recorded.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  ChangeHistory,
  Checkbox,
  Notice,
  Skeleton,
  type ChangeHistoryEntry,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { historyRows, type HistoryEntry, type HistoryRow } from "../../lib/admin-person";
import { VERIFICATION_METHODS } from "../../lib/admin-verification";
import { FEDERATION_ROLES } from "../../lib/admin-users";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import { finnishDate, type PersonField } from "../../lib/profile";
import { fullName } from "../../lib/who-can-act";
import { usePersonTexts } from "../profile/person-texts";
import { AdminSection } from "./AdminSection";

type Shown = { items: HistoryEntry[]; next: string | null };

export function PersonHistory({
  personId,
  revision,
  onLost,
}: {
  personId: string;
  /** Changes when something was saved: the history is then read again from the newest. */
  revision: number;
  onLost: () => void;
}) {
  const t = useTranslations("admin.person.history");
  const call = useAuthorized();
  const [shown, setShown] = useState<Shown | null>(null);
  const [state, setState] = useState<"loading" | "failed" | "idle">("loading");
  const [withViews, setWithViews] = useState(true);
  const toEntry = useHistoryTexts();
  // Counts the reads: an answer to an older one is dropped.
  const generation = useRef(0);
  const count = useRef<HTMLParagraphElement>(null);

  const read = useCallback(
    async (before: Shown | null) => {
      const mine = ++generation.current;
      setState("loading");
      try {
        const { data, response } = await call((headers) =>
          browserApi.GET("/users/{personId}/history", {
            headers,
            params: { path: { personId }, query: before?.next ? { cursor: before.next } : {} },
          }),
        );
        if (mine !== generation.current) return;
        if (response.status === 403 || response.status === 404) onLost();
        // The place in the list is too old to go on from: read it from the newest.
        else if (response.status === 400 && before) void read(null);
        else if (!data) setState("failed");
        else {
          const next = data.nextCursor ?? null;
          setShown({ items: [...(before?.items ?? []), ...data.items], next });
          setState("idle");
          // The button that had the focus is gone.
          if (before && next === null) count.current?.focus();
        }
      } catch {
        if (mine === generation.current) setState("failed");
      }
    },
    [call, personId, onLost],
  );

  useEffect(() => {
    const timer = setTimeout(() => void read(null));
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
  }, [read, revision]);

  const rows = (shown?.items ?? [])
    .flatMap(historyRows)
    .filter((row) => withViews || row.kind !== "viewed");

  return (
    <AdminSection title={t("title")}>
      <div className="flex flex-col gap-1">
        <Checkbox label={t("withViews")} isSelected={withViews} onChange={setWithViews} />
        <p className="text-meta text-muted">{t("lead")}</p>
      </div>
      {shown === null && state === "loading" && <Skeleton label={t("loading")} />}
      {shown && (
        <>
          <ChangeHistory
            caption={t("title")}
            labels={{
              time: t("columns.time"),
              actor: t("columns.actor"),
              what: t("columns.what"),
              before: t("columns.before"),
              after: t("columns.after"),
            }}
            entries={rows.map(toEntry)}
            emptyText={t(shown.next ? "noneYet" : "none")}
          />
          <p ref={count} tabIndex={-1} role="status" className="sr-only">
            {t("count", { count: rows.length })}
          </p>
        </>
      )}
      {state === "failed" && (
        <Notice
          tone="error"
          size="compact"
          title={t("failed")}
          isLive
          actions={
            <Button variant="secondary" onPress={() => void read(shown?.next ? shown : null)}>
              {t("retry")}
            </Button>
          }
        />
      )}
      {shown?.next && state !== "failed" && (
        <div className="flex">
          <Button
            variant="secondary"
            isPending={state === "loading"}
            onPress={() => void read(shown)}
          >
            {t("more")}
          </Button>
        </div>
      )}
    </AdminSection>
  );
}

const NONE = "–";

function useHistoryTexts(): (row: HistoryRow) => ChangeHistoryEntry {
  const t = useTranslations("admin.person.history");
  const profile = useTranslations("profile");
  const verification = useTranslations("admin.verification");
  const roleName = useTranslations("admin.roles");
  const loginStatus = useTranslations("admin.loginStatus");
  const avatars = useTranslations("avatar.names");
  const { genderName, gradeName } = usePersonTexts();
  const locale = useLocale() === "en" ? "en" : "fi";

  const fieldName = (field: PersonField) => {
    switch (field) {
      case "dateOfBirth":
        return t("dateOfBirth");
      case "avatar":
        return profile("sections.avatar");
      case "publicPageVisible":
        return profile("publicPage.label");
      default:
        return profile(`fields.${field}`);
    }
  };
  const fieldValue = (field: PersonField, value: string | boolean | null) => {
    if (typeof value === "boolean") return profile(value ? "publicPage.on" : "publicPage.off");
    if (field === "avatar") {
      return value === null
        ? profile("avatarChoice.initials")
        : avatars.has(value as never)
          ? avatars(value as never)
          : value;
    }
    if (!value) return NONE;
    if (field === "dateOfBirth") return finnishDate(value);
    if (field === "gender" && genderName.has(value as never)) return genderName(value as never);
    if (field === "judoGrade") return gradeName(value) || value;
    return value;
  };
  const role = (code: string) => {
    const known = FEDERATION_ROLES.find((each) => each === code);
    return known ? roleName(known) : code;
  };
  const status = (code: string | null) =>
    code === null ? NONE : loginStatus.has(code as never) ? loginStatus(code as never) : code;
  const link = (code: string | null, reason: string | null) => {
    if (reason !== null && t.has(`linkEnds.${reason}` as never)) {
      return t(`linkEnds.${reason}` as never);
    }
    if (code === null) return NONE;
    return t.has(`linkStatus.${code}` as never) ? t(`linkStatus.${code}` as never) : code;
  };

  const withCheck = (label: string, entry: HistoryEntry) => {
    const method = VERIFICATION_METHODS.find((each) => each === entry.after?.["check"]);
    if (method === undefined) return label;
    const check = verification(`methods.${method}`);
    const note = entry.after?.["checkNote"];
    return typeof note === "string" && note
      ? t("withCheckNote", { label, check, note })
      : t("withCheck", { label, check });
  };

  const what = (row: HistoryRow): Pick<ChangeHistoryEntry, "what" | "values"> => {
    switch (row.kind) {
      case "viewed":
        return { what: t("viewed") };
      case "field":
        return {
          what: fieldName(row.field),
          values: {
            before: fieldValue(row.field, row.before),
            after: fieldValue(row.field, row.after),
          },
        };
      case "contact":
        return {
          what: fieldName(row.field),
          values: { before: t("notStored"), after: t("notStored"), isNotStored: true },
        };
      case "role":
        return {
          what: t(row.isGranted ? "roleGranted" : "roleRemoved"),
          values: row.isGranted
            ? { before: NONE, after: role(row.role) }
            : { before: role(row.role), after: NONE },
        };
      case "account": {
        const event =
          row.after === "blacklisted"
            ? "blacklisted"
            : row.after === "deactivated"
              ? "deactivated"
              : row.before === "blacklisted"
                ? "unblocked"
                : "reactivated";
        return {
          what:
            row.reason === null
              ? t(`account.${event}`)
              : t("accountReason", { what: t(`account.${event}`), reason: row.reason }),
          values: { before: status(row.before), after: status(row.after) },
        };
      }
      case "delegation": {
        const delegation = row.entry.delegation;
        return {
          what: withCheck(
            t(`delegation.${row.event}`, {
              type: delegation?.type ?? "",
              name: delegation ? fullName(delegation.delegate) : "",
            }),
            row.entry,
          ),
          values: { before: link(row.before, null), after: link(row.after, row.endReason) },
        };
      }
      case "other":
        switch (row.entry.action) {
          case "claim_invitation_created":
            return { what: withCheck(t("invitation.created"), row.entry) };
          case "claim_invitation_revoked":
            return { what: t("invitation.revoked") };
          case "claim_invitation_expired":
            return { what: t("invitation.expired") };
          case "claim_invitation_accepted":
            return { what: t("invitation.accepted") };
          default:
            return { what: row.entry.action };
        }
    }
  };

  return (row) => {
    const { occurredAt, actor, via } = row.entry;
    return {
      id: row.id,
      time: t("at", {
        date: formatFinnishDay(occurredAt),
        time: formatFinnishTime(occurredAt, locale),
      }),
      actor: actor ? fullName(actor) : t(via?.startsWith("command:") ? "command" : "system"),
      ...what(row),
    };
  };
}
