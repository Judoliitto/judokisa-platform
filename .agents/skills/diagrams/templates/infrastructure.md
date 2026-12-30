# Template: infrastructure map

Target: the section "What runs on staging" in `infra/README.md`. Copy the part below the line, and replace the examples and everything in `<…>`. When production exists, add a section of its own only for what differs there.

Where the facts are:

| Fact | Source |
|---|---|
| Resources of an environment | `infra/src/index.ts` and what it calls |
| Who can use a resource | The roles and policies in `infra/src/` |
| CI's roles, their limits and the state | `infra/bootstrap/account.yaml` |
| Which job uses which role | The `environment` and `role-to-assume` of each job in `.github/workflows/` |
| What a deploy starts afterwards | The steps after `pulumi up` in `.github/workflows/deploy-staging.yml` |

Draw what `main` deploys. Leave out the throwaway stacks (`infra/probe`, `infra/dsql-trial`). An IAM role is not a box in the first diagram: its name goes in the table, and its right is the label of the arrow. In the second diagram, CI's roles are boxes. Mark everything that the internet can reach with an arrow from `([Internet])`. If nothing can be reached, say so in the text.

---

## What runs on staging

<What is there, in one or two sentences, and what the internet can reach.>

```mermaid
flowchart LR
  internet([Internet])
  subgraph aws["AWS staging account, eu-north-1"]
    api[API<br/>Lambda]
    db[(Database<br/>Aurora DSQL)]
    logs[(Logs<br/>CloudWatch)]
  end
  internet -- HTTPS --> api
  api -- as judokisa_api --> db
  api -- writes --> logs
```

| Resource | What it is for | Who can use it | Code |
|---|---|---|---|
| <name as in the diagram> | <one sentence> | <roles or people> | <link> |

**Not built yet:** <one line, with a link to the delivery plan>.

### How a change gets there

```mermaid
flowchart TB
  main([Merge to main])
  subgraph github[GitHub Actions]
    preview[Preview]
    deploy[Deploy]
  end
  subgraph aws[AWS staging account]
    deployrole[Deploy role]
    resources[Resources]
  end
  main --> preview --> deploy
  deploy -- signs in as --> deployrole
  deployrole -- changes --> resources
```

<Two or three rules that the diagram shows and that must stay true, each with its source.>

**Update this section in the same pull request as the resources**, with the diagrams skill.
