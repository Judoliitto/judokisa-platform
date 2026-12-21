/** BR-API-004. The version sent in the body can be used verbatim as If-Match. */
export function version(updatedAt: Date): string {
  return `"${String(updatedAt.getTime())}"`;
}

/** Keep versions distinct even on a stopped clock or two edits in the same millisecond. */
export function nextUpdatedAt(current: Date, now: Date): Date {
  return new Date(Math.max(current.getTime() + 1, now.getTime()));
}
