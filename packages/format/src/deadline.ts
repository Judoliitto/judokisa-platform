// The one rule for when a deadline has passed (domain-model.md §4). The API decides by it and the
// web app shows by it. Queries return the stored deadline instead of comparing it in SQL, so there
// is no second formula to keep in step.

const MINUTE = 60_000;

/**
 * The first instant after a deadline. People enter and read deadlines to the minute, so one is
 * open through the whole minute shown: 23:59 closes at 00:00:00. An opening time is not a
 * deadline.
 */
export const deadlineEnd = (deadline: Date): Date =>
  new Date((Math.floor(deadline.getTime() / MINUTE) + 1) * MINUTE);

export const deadlinePassed = (deadline: Date, now: Date): boolean => now >= deadlineEnd(deadline);
