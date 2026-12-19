#!/usr/bin/env bash
# Turns the review agent's structured result into GitHub issues, a summary
# comment and a pass/fail result (AGENTS.md "Review").
# Inputs (environment): GH_TOKEN, REPO, PR, RESULT, RUN_URL, BASE_REF, WORKFLOW_FILE.
set -euo pipefail

marker="<!-- agent-review-summary -->"

post_summary() {
  local body_file=$1
  local id
  id=$(gh api "repos/$REPO/issues/$PR/comments" --paginate \
        -q ".[] | select(.body | contains(\"$marker\")) | .id" | head -n1)
  if [ -n "$id" ]; then
    gh api -X PATCH "repos/$REPO/issues/comments/$id" -F body=@"$body_file" >/dev/null
  else
    gh pr comment "$PR" -R "$REPO" --body-file "$body_file" >/dev/null
  fi
}

work=$(mktemp -d)

# The review action skips itself when this PR's copy of the review workflow
# differs from the base branch's (it refuses to run a workflow the PR may have
# edited). That is expected, not a breakage, so the summary says so plainly.
# The job still fails: otherwise touching the workflow would be a way to get a
# green review without any review.
workflow_differs() {
  [ -n "${WORKFLOW_FILE:-}" ] && [ -n "${BASE_REF:-}" ] && [ -f "$WORKFLOW_FILE" ] || return 1
  gh api -H "Accept: application/vnd.github.raw" \
    "repos/$REPO/contents/$WORKFLOW_FILE?ref=$BASE_REF" > "$work/base-workflow.yml" 2>/dev/null || return 1
  ! cmp -s "$WORKFLOW_FILE" "$work/base-workflow.yml"
}

if [ -z "${RESULT:-}" ] || ! jq -e '.findings | type == "array"' <<<"$RESULT" >/dev/null 2>&1; then
  if workflow_differs; then
    if gh pr diff "$PR" -R "$REPO" --name-only 2>/dev/null | grep -qxF "$WORKFLOW_FILE"; then
      reason="This pull request changes \`$WORKFLOW_FILE\`, and the review action only runs a workflow that is identical to the one on \`$BASE_REF\`."
      next="Every change to the review workflow is skipped like this. This check stays red so that the pull request is merged only by a deliberate human decision: check it by hand against REVIEW.md first. Reviews run again on the next pull request after this one is merged."
    else
      reason="\`$WORKFLOW_FILE\` on \`$BASE_REF\` has changed since this branch was created, and the review action only runs a workflow that is identical to the one on \`$BASE_REF\`."
      next="Update this branch from \`$BASE_REF\` to get a review."
    fi
    printf '%s\n### Agent review skipped (expected)\n\n%s\n\n%s\n\n<sub>[Workflow run](%s)</sub>\n' \
      "$marker" "$reason" "$next" "$RUN_URL" > "$work/summary.md"
    post_summary "$work/summary.md"
    echo "::error::Agent review skipped (expected): the review workflow differs from $BASE_REF; a human decides on merging"
    exit 1
  fi
  printf '%s\n**Agent review failed to produce a result.** See the [workflow run](%s). Merging should wait for a successful review.\n' \
    "$marker" "$RUN_URL" > "$work/summary.md"
  post_summary "$work/summary.md"
  echo "::error::The review produced no structured result"
  exit 1
fi

jq '.' <<<"$RESULT" > "$work/result.json"

# Slice label of the issue this PR closes, if any.
slice=""
for n in $(gh pr view "$PR" -R "$REPO" --json closingIssuesReferences -q '.closingIssuesReferences[].number' 2>/dev/null || true); do
  slice=$(gh issue view "$n" -R "$REPO" --json labels -q '.labels[].name' | grep -m1 '^slice-' || true)
  [ -n "$slice" ] && break
done

labels_for() {
  local l="bug,$1,found-in-review"
  [ -n "$slice" ] && l="$l,$slice"
  echo "$l"
}

issue_lines=()

# One issue per P2 finding, de-duplicated by a fingerprint in the body.
count=$(jq '[.findings[] | select(.priority == "P2")] | length' "$work/result.json")
for i in $(seq 0 $((count - 1))); do
  f=$(jq -c "[.findings[] | select(.priority == \"P2\")][$i]" "$work/result.json")
  title=$(jq -r '.title' <<<"$f")
  file=$(jq -r '.file' <<<"$f")
  fp=$(printf '%s|%s' "$file" "$title" | sha256sum | cut -c1-12)
  existing=$(gh issue list -R "$REPO" --state all --label found-in-review \
               --search "\"review-fingerprint $fp\" in:body" --json number -q '.[0].number')
  if [ -n "$existing" ]; then
    issue_lines+=("- P2 #$existing $title (already filed)")
    continue
  fi
  jq -r --arg pr "$PR" --arg fp "$fp" '
    "**Priority:** P2\n\n" +
    "**Where:** `\(.file)\(if .line then ":\(.line)" else "" end)`" +
    (if (.spec_ids // []) | length > 0 then " · \(.spec_ids | join(", "))" else "" end) + "\n\n" +
    "**Found in:** #\($pr)\n\n\(.description)\n\n" +
    "<sub>review-fingerprint \($fp)</sub>"' <<<"$f" > "$work/issue.md"
  url=$(gh issue create -R "$REPO" --title "$title" --body-file "$work/issue.md" --label "$(labels_for P2)")
  issue_lines+=("- P2 #${url##*/} $title")
done

# All P3 findings of this PR in one issue, updated on later runs.
p3=$(jq '[.findings[] | select(.priority == "P3")] | length' "$work/result.json")
if [ "$p3" -gt 0 ]; then
  {
    printf '**Priority:** P3\n\n**Found in:** #%s\n\n' "$PR"
    jq -r '.findings[] | select(.priority == "P3") |
      "- **\(.title)** — `\(.file)\(if .line then ":\(.line)" else "" end)`: \(.description)"' "$work/result.json"
    printf '\n<sub>review-p3 pr-%s</sub>\n' "$PR"
  } > "$work/p3.md"
  existing=$(gh issue list -R "$REPO" --state open --label found-in-review \
               --search "\"review-p3 pr-$PR\" in:body" --json number -q '.[0].number')
  if [ -n "$existing" ]; then
    gh issue edit "$existing" -R "$REPO" --body-file "$work/p3.md" >/dev/null
    issue_lines+=("- P3 #$existing $p3 minor findings (updated)")
  else
    url=$(gh issue create -R "$REPO" --title "Minor review findings in #$PR" --body-file "$work/p3.md" --label "$(labels_for P3)")
    issue_lines+=("- P3 #${url##*/} $p3 minor findings")
  fi
fi

blocking=$(jq '[.findings[] | select(.priority == "P0" or .priority == "P1")] | length' "$work/result.json")

{
  echo "$marker"
  if [ "$blocking" -gt 0 ]; then
    echo "### Agent review: $blocking blocking finding(s) — do not merge"
  else
    echo "### Agent review: no P0 or P1 found"
  fi
  echo
  jq -r '.summary' "$work/result.json"
  echo
  if [ "$blocking" -gt 0 ]; then
    echo "**Blocking (fix before merging):**"
    jq -r '.findings[] | select(.priority == "P0" or .priority == "P1") |
      "- **\(.priority)** \(.title) — `\(.file)\(if .line then ":\(.line)" else "" end)`"' "$work/result.json"
    echo
  fi
  if [ "${#issue_lines[@]}" -gt 0 ]; then
    echo "**Filed as issues (merge allowed):**"
    printf '%s\n' "${issue_lines[@]}"
    echo
  fi
  echo "<sub>[Workflow run]($RUN_URL)</sub>"
} > "$work/summary.md"

post_summary "$work/summary.md"

if [ "$blocking" -gt 0 ]; then
  echo "::error::$blocking P0/P1 finding(s)"
  exit 1
fi
