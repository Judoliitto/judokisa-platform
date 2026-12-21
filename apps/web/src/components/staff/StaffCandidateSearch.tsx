// Finding the account to add (F8-staff-add): an exact email or a name. The text goes in the
// request body, never in the address, and is not kept or logged (BR-CMP-024).
import { useEffect, useRef, useState } from "react";
import { RadioGroup, TextField, Search } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import type { StaffCandidate } from "../../lib/staff";

export interface StaffCandidateSearchProps {
  competitionId: string;
  selected: string | null;
  onSelect: (accountId: string | null) => void;
}

const DELAY_MS = 300;

export function StaffCandidateSearch({
  competitionId,
  selected,
  onSelect,
}: StaffCandidateSearchProps) {
  const t = useTranslations("manage.staff.dialog");
  const call = useAuthorized();
  const [text, setText] = useState("");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "busy" }
    | { kind: "failed" }
    | { kind: "done"; list: StaffCandidate[] }
  >({ kind: "idle" });
  const latest = useRef(0);

  useEffect(() => {
    const q = text.trim();
    const request = ++latest.current;
    onSelect(null);
    if (Array.from(q).length < 2) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "busy" });
    const timer = setTimeout(() => {
      void call((headers) =>
        browserApi.POST("/competitions/{competitionId}/staff-candidates/search", {
          headers,
          params: { path: { competitionId } },
          body: { q },
        }),
      )
        .then(({ data }) => {
          if (request !== latest.current) return;
          setState(data ? { kind: "done", list: data.items } : { kind: "failed" });
        })
        .catch(() => {
          if (request === latest.current) setState({ kind: "failed" });
        });
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, competitionId, call]);

  const count = state.kind === "done" ? state.list.length : 0;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <TextField
        label={t("search")}
        type="search"
        icon={Search}
        value={text}
        onChange={setText}
        description={t("searchHelp")}
        autoComplete="off"
        {...(state.kind === "failed" && { errorMessage: t("searchFailed") })}
      />
      <p role="status" className="text-meta text-muted">
        {state.kind === "busy"
          ? t("searching")
          : state.kind === "done"
            ? t("results", { count })
            : ""}
      </p>
      {state.kind === "done" && count > 0 && (
        <RadioGroup
          label={t("candidates")}
          value={selected ?? ""}
          onChange={onSelect}
          options={state.list.map((candidate) => ({
            value: candidate.accountId,
            label: candidate.name,
            description: [
              candidate.clubName,
              candidate.birthYear !== null && t("candidateYear", { year: candidate.birthYear }),
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
        />
      )}
    </div>
  );
}
