#!/usr/bin/env python3
# SPDX-License-Identifier: EUPL-1.2
"""Spec check: keeps specs/ consistent with itself so that specs don't drift.

Run from anywhere:  python3 scripts/check-specs.py
Exit code 0 = no errors (warnings may be printed), 1 = errors.

Uses the Python standard library only, so it runs without installs. The two
YAML contracts are read line by line in the shapes they are written in; full
OpenAPI validation belongs to the contract tests that come with the code.

What it checks (see specs/README.md, "Spec check"):
  links      relative Markdown links and #anchors resolve
  ids        BR-/AC-/NTF- IDs are defined once, use a known area code and every
             reference points to a defined ID; each AC names the BRs it verifies
  questions  every Qn exists; a spec's open-questions table doesn't list an
             answered question as still open; permissions.yaml `open` cells
             only cite unanswered questions
  perms      permissions.yaml action IDs are unique and well formed, grants use
             known roles and scopes; every permission action named in a spec
             exists
  api        every openapi.yaml operation has a unique operationId, a known
             x-permission and valid x-public-api / x-cache values; it is listed
             in a feature spec with the same permission; an Approved spec's
             operations are all in openapi.yaml
  index      the specs index links every spec, and its status matches the
             spec's own Status row
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPECS = ROOT / "specs"
TEMPLATE = SPECS / "_template.md"
MAX_LINES = 500

errors, warnings = [], []


def rel(p):
    return os.path.relpath(p, ROOT)


def err(path, line, msg):
    errors.append(f"{rel(path)}:{line}: {msg}")


def warn(path, line, msg):
    warnings.append(f"{rel(path)}:{line}: {msg}")


# --------------------------------------------------------------------------
# Files
# --------------------------------------------------------------------------

def repo_files():
    try:
        out = subprocess.check_output(
            ["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, text=True)
        files = [ROOT / f for f in out.splitlines()]
    except (OSError, subprocess.CalledProcessError):
        files = [p for p in ROOT.rglob("*") if ".git" not in p.parts]
    return [f for f in files if f.is_file() and ".claude" not in f.relative_to(ROOT).parts]


FILES = repo_files()
MD = [f for f in FILES if f.suffix == ".md"]
SPEC_MD = [f for f in MD if SPECS in f.parents and f != TEMPLATE]
TEXT = {f: f.read_text(encoding="utf-8") for f in MD + [f for f in FILES if f.suffix in (".yaml", ".yml")]}


def prose_lines(path):
    """(line number, text) outside fenced code blocks, inline code removed."""
    in_code = False
    for n, line in enumerate(TEXT[path].split("\n"), 1):
        if line.lstrip().startswith("```"):
            in_code = not in_code
            continue
        if not in_code:
            yield n, line


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def unquote(s):
    return s.strip().strip("`").strip()


# --------------------------------------------------------------------------
# links
# --------------------------------------------------------------------------

def slug(heading):
    h = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading)  # [text](url) -> text
    h = re.sub(r"<[^>]+>", "", h).strip().lower()
    return re.sub(r"[^\w\- ]", "", h).replace(" ", "-")


_anchor_cache = {}


def anchors(path):
    if path not in _anchor_cache:
        seen, out = {}, set()
        for _, line in prose_lines(path):
            m = re.match(r"^#{1,6}\s+(.*?)\s*#*\s*$", line)
            if m:
                s = slug(m.group(1))
                out.add(s if s not in seen else f"{s}-{seen[s]}")
                seen[s] = seen.get(s, 0) + 1
            out.update(re.findall(r'<a\s+(?:id|name)="([^"]+)"', line))
        _anchor_cache[path] = out
    return _anchor_cache[path]


LINK = re.compile(r"\]\(([^)\s]+)\)")


def check_links():
    for f in MD:
        if f == TEMPLATE:  # its example links are written for copies in features/
            continue
        for n, line in prose_lines(f):
            for target in LINK.findall(re.sub(r"`[^`]*`", "", line)):
                if re.match(r"^[a-z][a-z0-9+.-]*:|^/", target):
                    continue
                path, _, frag = target.partition("#")
                dest = (f.parent / path).resolve() if path else f
                if not dest.exists():
                    err(f, n, f"broken link: {target}")
                elif frag and dest.suffix == ".md" and dest in TEXT and frag not in anchors(dest):
                    err(f, n, f"broken anchor: {target}")


# --------------------------------------------------------------------------
# ids
# --------------------------------------------------------------------------

ID_RE = re.compile(r"\b(BR|AC|NTF)-([A-Z]+)-(\d{3})\b")
DEF_ROW = re.compile(r"^\|\s*`?((?:BR|AC|NTF)-[A-Z]+-\d{3})`?\s*\|")
DEF_HEAD = re.compile(r"^#{2,6}\s+`?((?:AC|BR|NTF)-[A-Z]+-\d{3})`?")


def area_codes():
    codes, in_table = set(), False
    for _, line in prose_lines(SPECS / "README.md"):
        if line.startswith("Area codes"):
            in_table = True
        elif in_table and line.startswith("|"):
            codes.update(re.findall(r"`([A-Z]+)`", line))
        elif in_table and line.strip() and not line.startswith("|"):
            break
    return codes


def check_ids():
    defs, verifies = {}, {}
    codes = area_codes()
    for f in SPEC_MD:
        current_ac = None
        for n, line in prose_lines(f):
            m = DEF_ROW.match(line) or DEF_HEAD.match(line)
            if m:
                i = m.group(1)
                if i in defs:
                    err(f, n, f"{i} is already defined at {defs[i]}")
                else:
                    defs[i] = f"{rel(f)}:{n}"
                current_ac = i if (DEF_HEAD.match(line) and i.startswith("AC-")) else (
                    None if line.startswith("#") else current_ac)
                if i.split("-")[1] not in codes:
                    err(f, n, f"{i}: area code {i.split('-')[1]} is not in the specs/README.md area code table")
                continue
            if line.startswith("#"):
                current_ac = None
            if current_ac and line.startswith("Verifies:"):
                verifies[current_ac] = (f, n, ID_RE.findall(line))
    # references
    for f, text in TEXT.items():
        if f == TEMPLATE:
            continue
        section = ""
        for n, line in enumerate(text.split("\n"), 1):
            if line.startswith("#"):
                section = line
            if f == SPECS / "README.md" and "Stable IDs" in section:
                continue  # the ID format table uses example IDs
            for m in ID_RE.finditer(line):
                if m.group(0) not in defs:
                    err(f, n, f"{m.group(0)} is not defined in any spec")
    # every AC says what it verifies
    for i, where in defs.items():
        p, ln = where.rsplit(":", 1)
        if "retired" in TEXT[ROOT / p].split("\n")[int(ln) - 1].lower():
            continue
        if i.startswith("AC-"):
            if i not in verifies:
                err(Path(ROOT / where.split(":")[0]), where.split(":")[1], f"{i} has no 'Verifies:' line")
            else:
                f, n, refs = verifies[i]
                if not any(r[0] == "BR" for r in refs):
                    err(f, n, f"{i}: 'Verifies:' names no BR- rule")
    verified = {"-".join(r) for _, _, refs in verifies.values() for r in refs}
    for i, where in defs.items():
        if i.startswith("BR-") and i not in verified:
            p, n = where.rsplit(":", 1)
            if "retired" not in TEXT[ROOT / p].split("\n")[int(n) - 1].lower():
                warn(ROOT / p, n, f"{i} is not verified by any acceptance criterion")
    return defs


# --------------------------------------------------------------------------
# questions
# --------------------------------------------------------------------------

def questions():
    qs = {}
    for name in ("open-questions.md", "decision-log.md"):
        f = SPECS / name
        for n, line in prose_lines(f):
            if not re.match(r"^\|\s*Q\d+\s*\|", line):
                continue
            c = cells(line)
            q = c[0]
            if q in qs:
                err(f, n, f"{q} is defined twice")
            if name == "decision-log.md":
                qs[q] = "Answered"
            else:
                status = c[4] if len(c) > 4 else ""
                if status != "Open" and not status.startswith("On hold"):
                    err(f, n, f"{q} needs an unresolved status in the open register")
                qs[q] = status
    return qs


def check_questions(qs):
    answered = {q for q, s in qs.items() if s.lower().startswith("answered")}
    for f, text in TEXT.items():
        if f == TEMPLATE:
            continue
        for n, line in enumerate(text.split("\n"), 1):
            for q in re.findall(r"\b(Q\d+)\b", line):
                if q not in qs:
                    err(f, n, f"{q} is missing from open-questions.md and decision-log.md")
    # a spec's own open-questions table must not show an answered question as open
    for f in SPEC_MD:
        in_section = False
        for n, line in prose_lines(f):
            if line.startswith("#"):
                in_section = "open questions" in line.lower()
            elif in_section and line.startswith("|"):
                c = cells(line)
                for q in re.findall(r"\b(Q\d+)\b", c[0]):
                    if q in answered and "answered" not in line.lower():
                        err(f, n, f"{q} is answered in decision-log.md; update this row (mark it answered)")
    # permissions.yaml open cells
    f = SPECS / "permissions.yaml"
    for n, line in enumerate(TEXT[f].split("\n"), 1):
        m = re.match(r"^\s+question:\s*(Q\d+)", line)
        if m and m.group(1) in answered:
            err(f, n, f"open cell cites {m.group(1)}, which is answered; turn it into a grant or remove it")


# --------------------------------------------------------------------------
# perms
# --------------------------------------------------------------------------

def read_permissions():
    f = SPECS / "permissions.yaml"
    roles, scopes, actions = {}, set(), {}
    section, action, in_grants = None, None, False
    for n, raw in enumerate(TEXT[f].split("\n"), 1):
        line = raw.split(" #")[0].rstrip() if not raw.lstrip().startswith("#") else ""
        if not line:
            continue
        top = re.match(r"^([a-z_]+):", line)
        if top:
            section, in_grants = top.group(1), False
            continue
        indent = len(line) - len(line.lstrip())
        if section == "roles" and indent == 2:
            m = re.match(r"^\s+([a-z_]+):\s*\{.*kind:\s*([a-z]+)", line)
            if m:
                roles[m.group(1)] = m.group(2)
        elif section == "scopes" and indent == 2:
            m = re.match(r"^\s+([a-z_]+):", line)
            if m:
                scopes.add(m.group(1))
        elif section == "actions":
            m = re.match(r"^\s+- id:\s*(\S+)", line)
            if m:
                aid = m.group(1)
                if aid in actions:
                    err(f, n, f"action {aid} is defined twice")
                action = {"line": n, "grants": [], "status": "active"}
                actions[aid] = action
                in_grants = False
                if not re.fullmatch(r"[a-z_]+\.[a-z_]+", aid):
                    err(f, n, f"action ID {aid} is not <resource>.<verb> in snake_case")
                continue
            if action is None:
                continue
            m = re.match(r"^\s+grants:\s*(.*)$", line)
            if m:
                inline = m.group(1).strip()
                in_grants = not inline
                for role, scope in re.findall(r"([a-z_]+):\s*([a-z_]+)", inline):
                    action["grants"].append((n, role, scope))
                continue
            m = re.match(r"^\s+status:\s*([a-z_]+)", line)
            if m:
                action["status"] = m.group(1)
            if in_grants:
                m = re.match(r"^ {6}([a-z_]+):\s*([a-z_]+)\s*$", line)
                if m:
                    action["grants"].append((n, m.group(1), m.group(2)))
                elif indent <= 4:
                    in_grants = False
    return f, roles, scopes, actions


def check_permissions(perm):
    f, roles, scopes, actions = perm
    for aid, a in actions.items():
        if a["status"] not in ("active", "on_hold", "legacy"):
            err(f, a["line"], f"{aid}: unknown status {a['status']}")
        for n, role, scope in a["grants"]:
            if role not in roles:
                err(f, n, f"{aid}: unknown role {role}")
            if scope not in scopes:
                err(f, n, f"{aid}: unknown scope {scope}")
            elif scope == "competition" and roles.get(role) != "competition":
                err(f, n, f"{aid}: scope 'competition' is only valid on competition roles, not {role}")
    # action IDs named in specs: backticked <resource>.<verb> whose resource is known
    resources = {a.split(".")[0] for a in actions}
    for f2 in MD:
        if f2 == TEMPLATE:
            continue
        for n, line in prose_lines(f2):
            for token in re.findall(r"`([a-z_]+\.[a-z_]+)`", line):
                if token.split(".")[1] in FILE_EXTENSIONS:
                    continue
                if token.split(".")[0] in resources and token not in actions:
                    err(f2, n, f"permission action {token} is not in permissions.yaml")


# --------------------------------------------------------------------------
# api
# --------------------------------------------------------------------------

FILE_EXTENSIONS = {"md", "json", "yaml", "yml", "csv", "html", "xml", "txt", "js", "ts",
                   "py", "sql", "pdf", "ics", "png", "svg", "jpg", "zip", "shi"}
METHODS = {"get", "put", "post", "delete", "patch", "head", "options"}
PUBLIC_API = {"public-read", "app-key", "first-party", "results-client"}
CACHE = {"public-slow", "public-live", "private"}


def read_openapi():
    f = SPECS / "api" / "openapi.yaml"
    ops, in_paths, op = [], False, None
    for n, raw in enumerate(TEXT[f].split("\n"), 1):
        if raw.lstrip().startswith("#") or not raw.strip():
            continue
        if re.match(r"^\S", raw):
            in_paths = raw.startswith("paths:") and "{}" not in raw
            op = None
            continue
        if not in_paths:
            continue
        indent = len(raw) - len(raw.lstrip())
        key = raw.strip().split(":")[0]
        if indent == 4 and key in METHODS:
            op = {"line": n, "method": key}
            ops.append(op)
        elif indent <= 4:
            op = None
        elif op is not None and indent == 6:
            m = re.match(r"^\s+(operationId|x-permission|x-public-api|x-cache|x-audit):\s*(\S+)", raw)
            if m:
                op[m.group(1)] = unquote(m.group(2)).strip("'\"")
    return f, ops


def spec_status(f):
    for line in TEXT[f].split("\n")[:15]:
        m = re.match(r"^\|\s*\*\*Status\*\*\s*\|\s*([A-Za-z]+)", line)
        if m:
            return m.group(1)
    return None


def spec_operations():
    """operationId -> (file, line, permission) from feature spec API tables."""
    ops = {}
    for f in SPEC_MD:
        cols = None
        for n, line in prose_lines(f):
            if not line.startswith("|"):
                cols = None
                continue
            c = cells(line)
            if cols is None:
                lower = [x.lower() for x in c]
                cols = (lower.index("operationid"), lower.index("permission action")) \
                    if "operationid" in lower and "permission action" in lower else False
                continue
            if not cols or set("".join(c)) <= set("-: "):
                continue
            oid, perm = unquote(c[cols[0]]), unquote(c[cols[1]])
            if oid in ops:
                err(f, n, f"operationId {oid} is also listed at {ops[oid][0]}:{ops[oid][1]}")
            ops[oid] = (rel(f), n, perm)
    return ops


def check_api(perm):
    _, _, _, actions = perm
    f, ops = read_openapi()
    listed = spec_operations()
    seen = set()
    for oid, (p, n, permission) in listed.items():
        if not re.fullmatch(r"[a-z][A-Za-z0-9]+", oid):
            err(ROOT / p, n, f"operationId {oid} is not camelCase")
        if permission not in actions:
            err(ROOT / p, n, f"{oid}: permission action {permission} is not in permissions.yaml")
        elif actions[permission]["status"] != "active":
            err(ROOT / p, n, f"{oid}: permission action {permission} is {actions[permission]['status']}")
    for op in ops:
        oid = op.get("operationId")
        if not oid:
            err(f, op["line"], "operation has no operationId")
            continue
        if oid in seen:
            err(f, op["line"], f"operationId {oid} is used twice")
        seen.add(oid)
        permission = op.get("x-permission")
        if not permission:
            err(f, op["line"], f"{oid} has no x-permission (hard rule 1)")
        elif permission not in actions:
            err(f, op["line"], f"{oid}: x-permission {permission} is not in permissions.yaml")
        elif actions[permission]["status"] != "active":
            err(f, op["line"], f"{oid}: x-permission {permission} is {actions[permission]['status']}")
        if op.get("x-public-api") not in PUBLIC_API:
            err(f, op["line"], f"{oid}: x-public-api must be one of {sorted(PUBLIC_API)}")
        if op["method"] == "get" and op.get("x-cache") not in CACHE:
            err(f, op["line"], f"{oid}: GET needs x-cache, one of {sorted(CACHE)}")
        if oid not in listed:
            err(f, op["line"], f"{oid} is not listed in any feature spec's API table")
        elif permission and listed[oid][2] != permission:
            err(f, op["line"], f"{oid}: x-permission {permission} differs from {listed[oid][0]}:{listed[oid][1]} ({listed[oid][2]})")
    for oid, (p, n, _) in listed.items():
        if spec_status(ROOT / p) == "Approved" and oid not in seen:
            err(ROOT / p, n, f"{oid} is in an Approved spec but not in api/openapi.yaml")


# --------------------------------------------------------------------------
# index
# --------------------------------------------------------------------------

STATUSES = {"Planned", "Draft", "Review", "Approved",  # specs
            "Proposed", "Accepted", "Superseded", "Rejected", "Deprecated"}  # ADRs


def check_index():
    index = SPECS / "README.md"
    linked = set()
    for n, line in prose_lines(index):
        if not line.startswith("|"):
            continue
        c = cells(line)
        targets = LINK.findall(c[0])
        status = c[-1].split()[0] if c[-1] else ""
        if not targets:
            m = re.match(r"^`?([\w/.-]+\.md)`?$", c[0])
            if m and (SPECS / m.group(1)).exists():
                err(index, n, f"{m.group(1)} exists; link it in the index")
            continue
        for t in LINK.findall(line):
            linked.add((SPECS / t.split("#")[0]).resolve())
        dest = (SPECS / targets[0].split("#")[0]).resolve()
        if dest.suffix == ".md" and dest.exists() and dest != TEMPLATE and status in STATUSES:
            own = spec_status(dest)
            if own and own != status:
                err(index, n, f"index says {status}, {rel(dest)} says {own}")
    skip = {"README.md"}
    for f in SPEC_MD:
        if f.name in skip or SPECS / "requirements" in f.parents:
            continue
        if f.resolve() not in linked:
            err(f, 1, "not linked from the specs/README.md index")
        own = spec_status(f)
        if own is not None and own not in STATUSES:
            err(f, 1, f"unknown status {own}")


def check_sizes():
    for f in SPEC_MD:
        n = TEXT[f].count("\n")
        if n > MAX_LINES:
            warn(f, n, f"{n} lines; split files over ~{MAX_LINES} lines")


# --------------------------------------------------------------------------

def main():
    check_links()
    check_ids()
    check_questions(questions())
    perm = read_permissions()
    check_permissions(perm)
    check_api(perm)
    check_index()
    check_sizes()
    for w in warnings:
        print("warning:", w)
    for e in errors:
        print("error:", e)
    print(f"check-specs: {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
