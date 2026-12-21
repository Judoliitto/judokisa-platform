import { competitionKey } from "./overview.ts";

// BR-CMP-015. A UUID-shaped address would be read as an ID by getCompetition.
export function slugBase(name: string) {
  return (
    name
      .normalize("NFC")
      .toLowerCase()
      .replace(/[äå]/g, "a")
      .replace(/ö/g, "o")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "kilpailu"
  );
}

function slugCandidate(base: string, number: number) {
  const suffix = number === 1 ? "" : "-" + String(number);
  return base.slice(0, 200 - suffix.length).replace(/-$/, "") + suffix;
}

export function availableSlug(base: string, taken: ReadonlySet<string>) {
  for (let number = 1; ; number++) {
    const slug = slugCandidate(base, number);
    if (slug !== "kv" && competitionKey(slug)?.column === "slug" && !taken.has(slug)) return slug;
  }
}
