// Results of a competition in Judokisa's own terms, whatever source they come from
// (specs/features/results-interface.md §3.1, BR-RES-029). Pure code: no database, files or logs.
// Each source has its adapter in a folder of its own, which nothing here knows of.
export type * from "./neutral.ts";
export { matchResult, otherReason, standingsPoints, winningScore } from "./scoring.ts";
export { describeStructure, workOutStructure, type WorkedOutStructure } from "./structure.ts";
export { prepareResults } from "./prepare.ts";
