// How stored values are written for people, and what a deadline shown to the minute means: the
// same in the web app and in the API.
export { deadlineEnd, deadlinePassed } from "./deadline.ts";
export { decodeEntryId, encodeEntryId } from "./entry-code.ts";

/**
 * A weight class as it is shown: "-73" with a true minus, "−73" (U+2212). Only for display:
 * stored, API, form, address and export values keep the hyphen. The unit and the word for
 * "open" are the caller's texts.
 */
export const displayWeightClass = (label: string): string => label.replace(/^-/, "\u2212");
