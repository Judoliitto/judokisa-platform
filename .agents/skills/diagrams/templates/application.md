# Template: application map

Target: `apps/README.md`. Copy the part below the line, and replace the examples and everything in `<…>`.

Where the facts are:

| Fact | Source |
|---|---|
| What starts, and with which parts | `apps/*/src/main.ts`, `tools/dev/dev.mjs`, `apps/api/bin/`, `compose.yaml` |
| How the website reaches the API | `apps/web/src/lib/api.server.ts`, `apps/web/src/lib/api.ts` |
| What happens to a request | The comment at the top of `apps/api/src/app.ts`, and the code under it |
| Feature modules | The folders of `apps/api/src`, and the imports between them |
| Shared packages | `packages/`, and the dependencies in each `package.json` |
| What differs by environment | `apps/api/src/config.ts`, and the adapters in `notifications/` and `storage/` |

Draw the imports between feature modules only as groups. Most modules use each other's exported functions, and drawing every import explains nothing.

---

# Judokisa application

<What the application is, in one or two sentences.> This is what exists today. The target is in <link to `specs/architecture.md`>.

## What runs

```mermaid
flowchart LR
  visitor([Browser])
  subgraph ours[Judokisa]
    web[Website<br/>React Router]
    api[API<br/>/api/v1]
    db[(Database)]
  end
  visitor -- pages --> web
  visitor -- data and changes --> api
  web -- public data --> api
  api -- reads and writes --> db
```

| Part | What it does | Code |
|---|---|---|
| <name as in the diagram> | <one sentence> | <link> |

<What differs between environments, in a sentence or a short list.>

**Not built yet:** <one line, with a link to the delivery plan>.

## Inside the API

```mermaid
flowchart TB
  request([Request])
  who[Who is asking?]
  authz[Authorization<br/>permissions.yaml]
  modules[Feature modules]
  request --> who --> authz --> modules
```

<Two or three rules that the diagram shows and that must stay true, each with its source.>

| Group | Modules | What it owns |
|---|---|---|
| <group> | <links to folders> | <one sentence> |

## Shared packages

| Package | What it does | Used by |
|---|---|---|
| <link> | <one sentence> | <apps and packages> |

**Update this file in the same pull request as a change to the parts or arrows above**, with the diagrams skill.
