# Performance test

Measures the public pages and the API reads behind them, and compares with recorded numbers
([#1061](https://github.com/Judoliitto/judokisa-platform/issues/1061)).

```bash
pnpm exec playwright install chromium
```

```bash
pnpm perf staging
```

The first command is needed once. Instead of `staging`, give `local` (the local stack with `pnpm dev`
running, started as for the [browser tests](../e2e/README.md)) or an address. `--runs 5` takes more runs than the usual 3. A run takes about three minutes, makes
the requests one page or read at a time, and prints tables; it is no load test.

## What is measured

In Chromium, on a phone of 390 × 844 with 1.6 Mbit/s, 150 ms delay and a 4 times slower
processor, each load with an empty cache. With `local` the network isn't slowed: the development
server sends every source file apart, so its sizes and times only compare with other local runs.

| Number | What it is |
|---|---|
| Content | When the largest part of the page was drawn (Largest Contentful Paint) |
| Layout jumps | Sum of the layout shifts that no tap caused |
| Buttons work | When React has attached to every link, button and field of the page |
| JavaScript | Compressed bytes of the scripts that the page loads, in KB of 1000 bytes |
| Tap | From tapping a link to the new page's content |
| First byte | Of an API read that CloudFront doesn't have, on the machine's own connection |

Each is the median of the runs. One run before them is shown as "first": the first request after a
quiet time can hit a cold start. The pages, taps and reads are in [plan.mjs](plan.mjs); they show
sample data only.

## Comparing

[baseline.json](baseline.json) holds the recorded numbers of each target. JavaScript sizes are the
same on every machine, so growth of more than 1 KB is flagged. Times are compared only with
numbers from the same kind of machine (`darwin-arm64`, or `github-actions` for every CI runner),
and flagged when more than 25 % and 150 ms worse, layout jumps when 0.02 worse. A flag is a warning:
the command ends with an error only when something couldn't be measured.

After a change that is meant to move the numbers, record the new ones in the same pull request or
the next:

```bash
pnpm perf staging --record
```

CI can't commit. Its run prints the numbers as JSON ("To record" in the run's summary): copy
`js`, and `times` under the machine's name, into `baseline.json`.

## In CI

[performance.yml](../../.github/workflows/performance.yml) measures staging after each run of
"Deploy staging" that deployed ([deployed.mjs](deployed.mjs)), and when started by hand. The
result is in the run's summary. It is no required check.
