"""Look up literal source excerpts using the same formats as the spec checker."""
import argparse
import re
import runpy
import subprocess
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace

spec = SimpleNamespace(**runpy.run_path(str(Path(__file__).with_name("check-specs.py"))))
plan = spec.SPECS / "delivery-plan.md"
api, operations = spec.read_openapi()
permissions, _, _, actions = spec.read_permissions()
lines = {f: text.splitlines() for f, text in spec.TEXT.items()}


def ids(text):
    return [m.group() for m in spec.ID_RE.finditer(text) if m[1] in ("AC", "BR")]


def unique(matches, key):
    if len(matches) != 1:
        raise ValueError(f"{key}: expected one definition, found {len(matches)}")
    return matches[0]


def excerpt(file, n, stop=None):
    """One line or a block up to the next peer. Source locations are one-based."""
    end = n
    if stop:
        while end < len(lines[file]) and not re.match(stop, lines[file][end]):
            end += 1
    return "\n".join(lines[file][n-1:end]).rstrip("\n")


def show(file, n, body):
    print(f"{spec.rel(file)}:{n}\n{body}\n")


def yaml_block(file, n):
    line = lines[file][n-1]
    indent = len(line) - len(line.lstrip())
    return excerpt(file, n, rf"^ {{0,{indent}}}\S")


def api_links():
    # Keep path parameters even when the path has several methods.
    for op in operations:
        n = op["line"]
        start = next(i for i in range(n-1, 0, -1) if lines[api][i-1].startswith("  /"))
        path = excerpt(api, start, r"^    (?:" + "|".join(sorted(spec.METHODS)) + "):")
        yield op, start, path, yaml_block(api, n)


def show_refs(body):
    components = defaultdict(list)
    section = None
    for n, line in enumerate(lines[api], 1):
        if re.match(r"^  \w+:$", line):
            section = line.strip()[:-1]
        match = re.match(r"^    ([\w.-]+):", line)
        if section and match:
            components[f"#/components/{section}/{match[1]}"].append(n)
    queue = [body]
    seen = set()
    for block in queue:
        for ref in re.findall(r"""\$ref:\s*['"]?([^'"\s,}]+)""", block):
            if ref not in seen:
                seen.add(ref)
                n = unique(components[ref], ref)
                queue.append(yaml_block(api, n))
                show(api, n, queue[-1])


def operation(name, refs):
    op, start, path, body = unique([row for row in api_links() if row[0].get("operationId") == name], name)
    show(api, start, path)
    show(api, op["line"], body)
    permission = op.get("x-permission")
    if not permission or permission not in actions:
        raise ValueError(f"{name}: unresolved permission {permission}")
    n = actions[permission]["line"]
    show(permissions, n, yaml_block(permissions, n))
    if refs:
        show_refs(path + "\n" + body)


def lookup(requested):
    definitions = defaultdict(list)
    for file in spec.SPEC_MD:
        for n, line in spec.prose_lines(file):
            match = spec.DEF_HEAD.match(line) or spec.DEF_ROW.match(line)
            if match:
                definitions[match[1]].append((file, n))

    wanted = dict.fromkeys(requested)
    for key in list(wanted):
        if not key.startswith("AC-"):
            continue
        file, n = unique(definitions[key], key)
        body = excerpt(file, n, r"^#")
        links = [i for line in body.splitlines() if line.startswith("Verifies:") for i in ids(line)]
        if not links:
            print(f"{key}: no explicit Verifies links")
        wanted.update(dict.fromkeys(links))

    for key in wanted:
        file, n = unique(definitions[key], key)
        show(file, n, excerpt(file, n, r"^#" if lines[file][n-1].startswith("#") else None))

    references(wanted.keys())


def references(wanted):
    section = ""
    print("Literal references (delivery plan, operations and tests)")
    for n, line in spec.prose_lines(plan):
        if line.startswith("#"):
            section = line[4:] if line.startswith("### Slice ") else ""
        matches = sorted(wanted & ids(line))
        if section and matches:
            step = f" / {spec.cells(line)[0]}" if line.startswith("|") else ""
            print(f"{spec.rel(plan)}:{n} {section}{step} ({', '.join(matches)})")

    for op, _, path, body in api_links():
        matches = sorted(wanted & ids(path + "\n" + body))
        if matches:
            print(f"{spec.rel(api)}:{op['line']} {op.get('operationId', 'missing operationId')} "
                  f"({op.get('x-permission', 'missing permission')}) mentions {', '.join(matches)}")

    for file in sorted(spec.FILES):
        if ".test." in file.name:
            hits = defaultdict(list)
            for n, line in enumerate(file.read_text(encoding="utf-8").splitlines(), 1):
                for key in sorted(wanted & ids(line)):
                    hits[key].append(str(n))
            for key, positions in hits.items():
                print(f"{spec.rel(file)}:{','.join(positions)} ({key})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("id", nargs="?", help="AC or BR ID")
    source.add_argument("--issue", type=int, help="read IDs from a GitHub issue body")
    source.add_argument("--operation", help="OpenAPI operationId")
    parser.add_argument("--refs", action="store_true", help="expand local operation references")
    args = parser.parse_args()
    if args.refs and not args.operation:
        parser.error("--refs requires --operation")
    try:
        if spec.errors:
            parser.error("\n".join(spec.errors))
        if args.operation:
            operation(args.operation, args.refs)
        elif args.issue is not None:
            body = subprocess.check_output(
                ["gh", "issue", "view", str(args.issue), "--json", "body", "--jq", ".body"],
                cwd=spec.ROOT, text=True)
            if not ids(body):
                parser.error("no explicit AC or BR IDs in issue body")
            lookup(ids(body))
        else:
            if args.id not in ids(args.id):
                parser.error("expected an AC or BR ID")
            lookup([args.id])
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
