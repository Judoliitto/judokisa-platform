// The belt of an avatar (features/competitor-record.md BR-REC-022). It is worked out from the grade
// for every answer, and never stored or accepted.
export type BeltColour = "white" | "yellow" | "orange" | "green" | "blue" | "brown" | "black";

const KYU_BELTS: Readonly<Record<string, BeltColour>> = {
  kyu6: "white",
  kyu5: "yellow",
  kyu4: "orange",
  kyu3: "green",
  kyu2: "blue",
  kyu1: "brown",
};

/** The belt colour of a grade (BR-REC-022); white without one. */
export function beltOf(judoGrade: string | null): BeltColour {
  if (judoGrade?.startsWith("dan")) return "black";
  return KYU_BELTS[judoGrade ?? ""] ?? "white";
}
