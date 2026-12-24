// The standard categories (requirements §3) as choices for a person's default category and
// weight class. They only fill in a registration: the API saves any value, and each competition
// has categories of its own. profile.test.ts checks the list against the one new competitions get.
const list = [
  ["M", "Miehet", "Men", "-60 -66 -73 -81 -90 -100 +100"],
  ["M21", "U21 miehet", "U21 men", "-55 -60 -66 -73 -81 -90 +90"],
  ["P18", "U18 pojat", "U18 boys", "-45 -50 -60 -66 -73 -81 +81"],
  ["P15", "U15 pojat", "U15 boys", "-34 -38 -42 -46 -50 -55 -60 -66 +66"],
  ["P13", "U13 pojat", "U13 boys", "-30 -34 -38 -42 -46 -50 -55 +55"],
  ["P11", "U11 pojat", "U11 boys", "-27 -30 -34 -38 -42 -46 -50 -55 +55"],
  ["N", "Naiset", "Women", "-48 -52 -57 -63 -70 -78 +78"],
  ["N21", "U21 naiset", "U21 women", "-48 -52 -57 -63 -70 +70"],
  ["T18", "U18 tytöt", "U18 girls", "-44 -48 -52 -57 -63 +63"],
  ["T15", "U15 tytöt", "U15 girls", "-32 -36 -40 -44 -48 -52 -57 -63 +63"],
  ["T13", "U13 tytöt", "U13 girls", "-28 -32 -36 -40 -44 -48 -52 +52"],
  ["T11", "U11 tytöt", "U11 girls", "-25 -28 -32 -36 -40 -44 -48 -52 +52"],
] as const;

export const defaultCategories: readonly {
  readonly code: string;
  readonly name: { readonly fi: string; readonly en: string };
  readonly weightClasses: readonly string[];
}[] = list.map(([code, fi, en, weights]) => ({
  code,
  name: { fi, en },
  weightClasses: weights.split(" "),
}));
