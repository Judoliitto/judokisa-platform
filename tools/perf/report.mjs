// Medians, the comparison with the recorded numbers (baseline.json) and the tables.

/** JavaScript of the same build has the same size, so a small growth counts. */
const JS_LIMIT = 1024;
/** Times vary from run to run, also on the same kind of machine. */
const TIME_RATIO = 1.25;
const TIME_STEP = 150;
const JUMPS_STEP = 0.02;

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The kind of machine whose times can be compared with each other. */
export const machineKind = (env, platform, arch) =>
  env.GITHUB_ACTIONS === "true" ? "github-actions" : `${platform}-${arch}`;

/** What to record of a run: JavaScript sizes for every machine, times for this kind of it. */
export function toRecord(result) {
  const round = (metric, value) =>
    metric === "jumps" ? Math.round(value * 1000) / 1000 : Math.round(value);
  const js = {};
  const times = {};
  for (const [id, { median: numbers }] of Object.entries(result.pages)) {
    js[id] = Math.round(numbers.js);
    for (const metric of ["content", "jumps", "attached"])
      times[`${metric}:${id}`] = round(metric, numbers[metric]);
  }
  for (const [id, { median: value }] of Object.entries(result.taps))
    times[`tap:${id}`] = round("tap", value);
  for (const [id, { median: value }] of Object.entries(result.reads))
    times[`ttfb:${id}`] = round("ttfb", value);
  return { js, times };
}

/** The baseline with this run's numbers in place of the earlier ones of the same kind. */
export function record(baseline, result) {
  const { js, times } = toRecord(result);
  const earlier = baseline[result.target];
  return {
    ...baseline,
    [result.target]: { js, times: { ...earlier?.times, [result.machine]: times } },
  };
}

/** What is clearly worse than what was recorded, and what has nothing to compare with. */
export function compare(baseline, result) {
  const recorded = baseline[result.target];
  const { js, times } = toRecord(result);
  const earlier = recorded?.times?.[result.machine];
  const flags = [];
  const notes = [];
  if (!recorded)
    return { flags, notes: [`Nothing is recorded for ${result.target}: nothing was compared.`] };

  for (const [id, bytes] of Object.entries(js)) {
    const before = recorded.js[id];
    if (before === undefined) notes.push(`js:${id} has no recorded size.`);
    else if (bytes - before > JS_LIMIT)
      flags.push({ key: `js:${id}`, before, now: bytes, text: "JavaScript grew" });
  }
  if (!earlier) {
    notes.push(`No times are recorded for ${result.machine}: only JavaScript was compared.`);
    return { flags, notes };
  }
  for (const [key, now] of Object.entries(times)) {
    const before = earlier[key];
    if (before === undefined) {
      notes.push(`${key} has no recorded time.`);
      continue;
    }
    const limit = key.startsWith("jumps:")
      ? before + JUMPS_STEP
      : Math.max(before * TIME_RATIO, before + TIME_STEP);
    if (now > limit) flags.push({ key, before, now, text: "slower" });
  }
  return { flags, notes };
}

const ms = (value) => String(Math.round(value));
const kb = (bytes) => (bytes / 1000).toFixed(1);

const table = (head, rows) =>
  [head, head.map((_, i) => (i === 0 ? "---" : "---:")), ...rows]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");

/** The result as Markdown, which also reads well in a terminal. */
export function render(result, { flags, notes }) {
  const changed = new Set(flags.map(({ key }) => key));
  const cell = (key, text) => (changed.has(key) ? `${text} ⚠` : text);
  const lines = [
    `### Performance of ${result.target} (${result.machine})`,
    "",
    result.slowNetwork === false
      ? "Phone with a 4 times slower processor, on the machine's own network: a development server."
      : "Phone on 1.6 Mbit/s with 150 ms delay and a 4 times slower processor.",
    `Medians of ${String(result.runs)} runs;`,
    `"first" is an earlier run of its own, which can hit a cold start. ⚠ is clearly worse than recorded.`,
    "",
    table(
      ["Page", "Content ms", "first", "Layout jumps", "Buttons work ms", "first", "JavaScript KB"],
      Object.entries(result.pages).map(([id, { first, median: m }]) => [
        id,
        cell(`content:${id}`, ms(m.content)),
        ms(first.content),
        cell(`jumps:${id}`, m.jumps.toFixed(3)),
        cell(`attached:${id}`, ms(m.attached)),
        ms(first.attached),
        cell(`js:${id}`, kb(m.js)),
      ]),
    ),
    "",
    table(
      ["Tap on a link", "New content ms", "first"],
      Object.entries(result.taps).map(([id, { first, median: m }]) => [
        id,
        cell(`tap:${id}`, ms(m)),
        ms(first),
      ]),
    ),
    "",
    table(
      ["API read, not cached", "First byte ms", "first"],
      Object.entries(result.reads).map(([id, { first, median: m }]) => [
        id,
        cell(`ttfb:${id}`, ms(m)),
        ms(first),
      ]),
    ),
    "",
    flags.length === 0 ? "Nothing is clearly worse than recorded." : "Clearly worse than recorded:",
    ...flags.map(
      ({ key, before, now, text }) => `- ${key}: ${text}, ${String(before)} → ${String(now)}`,
    ),
    ...notes.map((note) => `- ${note}`),
  ];
  return lines.join("\n");
}
