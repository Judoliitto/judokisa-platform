// Every foreground/background token pair that packages/ui components use, checked by
// the contrast test (AC-UI-003, BR-UI-005). A component that puts a token on a new
// background adds the pair here in the same change.
//
// kind: "text" needs 4.5:1, "large-text" 3:1 (24 px, or 18.66 px bold),
// "non-text" 3:1 (control outlines, focus indicators). Disabled controls are exempt
// (WCAG 1.4.3), so `disabled` appears only on its own as a disabled state.

export type ContrastKind = "text" | "large-text" | "non-text";

export interface ContrastPair {
  foreground: string;
  background: string;
  kind: ContrastKind;
  /** Where the pair is used. */
  use: string;
}

export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  // Page
  { foreground: "ink", background: "bg", kind: "text", use: "body text" },
  { foreground: "muted", background: "bg", kind: "text", use: "secondary text" },
  { foreground: "ink", background: "surface", kind: "text", use: "text on panels" },
  { foreground: "muted", background: "surface", kind: "text", use: "secondary text on panels" },
  // Link
  { foreground: "navy-600", background: "bg", kind: "text", use: "Link inline and standalone" },
  { foreground: "navy-800", background: "bg", kind: "text", use: "Link hover" },
  { foreground: "navy-600", background: "surface", kind: "text", use: "Link on panels" },
  // Button
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "Button primary" },
  { foreground: "on-navy", background: "navy-800", kind: "text", use: "Button primary hover" },
  { foreground: "navy-600", background: "bg", kind: "non-text", use: "Button secondary outline" },
  { foreground: "navy-600", background: "surface", kind: "text", use: "Button secondary hover" },
  { foreground: "navy-800", background: "sky-500", kind: "text", use: "Button accent" },
  { foreground: "navy-800", background: "sky-300", kind: "text", use: "Button accent hover" },
  // IconButton
  { foreground: "navy-600", background: "bg", kind: "non-text", use: "IconButton plain icon" },
  {
    foreground: "navy-600",
    background: "sky-50",
    kind: "non-text",
    use: "IconButton plain pressed",
  },
  { foreground: "on-navy", background: "navy-600", kind: "non-text", use: "IconButton on navy" },
  {
    foreground: "on-navy",
    background: "navy-800",
    kind: "non-text",
    use: "IconButton on navy hover",
  },
  // Navigation (§5.3): BottomNav, Valikko, the account menu and the web header
  { foreground: "muted", background: "bg", kind: "text", use: "BottomNav item" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "BottomNav active item" },
  { foreground: "navy-600", background: "sky-50", kind: "text", use: "current menu row" },
  { foreground: "muted", background: "sky-50", kind: "text", use: "current task's detail" },
  { foreground: "on-navy", background: "navy-800", kind: "text", use: "header Valikko hover" },
  // Navigation count badges and the visible Valikko count description (§5.3)
  { foreground: "navy-800", background: "sky-500", kind: "text", use: "CountBadge on navy" },
  { foreground: "sky-500", background: "navy-600", kind: "non-text", use: "CountBadge on navy" },
  {
    foreground: "sky-500",
    background: "navy-800",
    kind: "non-text",
    use: "CountBadge on header hover",
  },
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "filled CountBadge" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "TabNav CountBadge" },
  { foreground: "muted", background: "bg", kind: "text", use: "Valikko count description" },
  {
    foreground: "muted",
    background: "surface",
    kind: "text",
    use: "Valikko count description on hover",
  },
  {
    foreground: "muted",
    background: "sky-50",
    kind: "text",
    use: "current Valikko count description",
  },
  // RoleRow: a held role's row
  { foreground: "ink", background: "sky-50", kind: "text", use: "held role's name" },
  { foreground: "success-fg", background: "sky-50", kind: "text", use: "held role's granted" },
  // Link variant card: the competition name
  { foreground: "ink", background: "bg", kind: "large-text", use: "CompetitionCard name" },
  {
    foreground: "muted",
    background: "bg",
    kind: "large-text",
    use: "CompetitionCard cancelled name",
  },
  // StatusBadge (text; the dot is decorative, BR-UI-009)
  { foreground: "success-fg", background: "bg", kind: "text", use: "StatusBadge success" },
  { foreground: "warning-fg", background: "bg", kind: "text", use: "StatusBadge warning" },
  { foreground: "error-fg", background: "bg", kind: "text", use: "StatusBadge error" },
  { foreground: "neutral-fg", background: "bg", kind: "text", use: "StatusBadge neutral" },
  // StatusBadge chip (also on the navy competition header)
  {
    foreground: "success-fg",
    background: "success-bg",
    kind: "text",
    use: "StatusBadge chip success",
  },
  {
    foreground: "warning-fg",
    background: "warning-bg",
    kind: "text",
    use: "StatusBadge chip warning",
  },
  { foreground: "error-fg", background: "error-bg", kind: "text", use: "StatusBadge chip error" },
  {
    foreground: "neutral-fg",
    background: "neutral-bg",
    kind: "text",
    use: "StatusBadge chip neutral",
  },
  // ClassTiles: the number in its badge and the weight of an empty or a draft class
  { foreground: "ink", background: "surface", kind: "text", use: "ClassTiles number, draft" },
  { foreground: "warning-fg", background: "warning-bg", kind: "text", use: "ClassTiles few" },
  { foreground: "muted", background: "surface", kind: "text", use: "ClassTiles empty class" },
  { foreground: "muted", background: "neutral-bg", kind: "text", use: "ClassTiles zero" },
  { foreground: "navy-600", background: "sky-50", kind: "text", use: "ClassTiles waiting" },
  // TabNav (Link variant tab)
  { foreground: "muted", background: "bg", kind: "text", use: "TabNav tab" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "TabNav current tab" },
  { foreground: "navy-600", background: "bg", kind: "non-text", use: "TabNav current underline" },
  // Notice
  { foreground: "on-navy", background: "error-banner", kind: "text", use: "Notice error banner" },
  {
    foreground: "warning-notice",
    background: "warning-bg",
    kind: "text",
    use: "Notice warning, siteNotice",
  },
  { foreground: "ink", background: "surface", kind: "text", use: "Notice info" },
  // RegistrationPanel
  { foreground: "success-fg", background: "bg", kind: "large-text", use: "RegistrationPanel open" },
  { foreground: "warning-fg", background: "bg", kind: "large-text", use: "RegistrationPanel full" },
  {
    foreground: "navy-600",
    background: "bg",
    kind: "non-text",
    use: "RegistrationPanel open border",
  },
  { foreground: "muted", background: "bg", kind: "text", use: "RegistrationPanel label" },
  // Competition header band (Link variant onNavy, level and area label)
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "Link onNavy, header text" },
  { foreground: "sky-200", background: "navy-600", kind: "text", use: "Link onNavy hover" },
  {
    foreground: "sky-300",
    background: "navy-600",
    kind: "text",
    use: "competition level and area",
  },
  {
    foreground: "sky-300",
    background: "error-banner",
    kind: "non-text",
    use: "focus ring on the error banner",
  },
  {
    foreground: "sky-300",
    background: "navy-800",
    kind: "non-text",
    use: "NavigationProgress bar on its track",
  },
  // DateBlock
  { foreground: "on-navy", background: "navy-600", kind: "large-text", use: "DateBlock day" },
  { foreground: "sky-200", background: "navy-600", kind: "text", use: "DateBlock month" },
  { foreground: "on-navy", background: "muted", kind: "large-text", use: "DateBlock muted day" },
  { foreground: "on-navy-muted", background: "muted", kind: "text", use: "DateBlock muted month" },
  // CompetitionCard chevron
  { foreground: "navy-600", background: "bg", kind: "non-text", use: "CompetitionCard chevron" },
  // TextField and Select (Q91)
  {
    foreground: "border-strong",
    background: "bg",
    kind: "non-text",
    use: "TextField and Select border",
  },
  { foreground: "ink", background: "bg", kind: "text", use: "TextField text" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "Select value" },
  { foreground: "muted", background: "bg", kind: "text", use: "TextField and Select label" },
  {
    foreground: "navy-600",
    background: "bg",
    kind: "non-text",
    use: "Select chevron, search icon",
  },
  // Form fields (#187)
  {
    foreground: "muted",
    background: "bg",
    kind: "text",
    use: "field placeholder, fixed text and unit",
  },
  { foreground: "success-fg", background: "bg", kind: "text", use: "TextField success mark" },
  { foreground: "warning-fg", background: "warning-bg", kind: "text", use: "field label flag" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "BilingualField labels" },
  { foreground: "ink", background: "sky-50", kind: "text", use: "RadioGroup chosen option" },
  {
    foreground: "muted",
    background: "sky-50",
    kind: "text",
    use: "RadioGroup chosen option description",
  },
  {
    foreground: "navy-600",
    background: "sky-50",
    kind: "non-text",
    use: "RadioGroup chosen border and dot",
  },
  { foreground: "on-navy", background: "navy-600", kind: "non-text", use: "Checkbox mark" },
  {
    foreground: "on-navy",
    background: "navy-600",
    kind: "non-text",
    use: "RadioGroup pictures mark",
  },
  { foreground: "bg", background: "navy-600", kind: "non-text", use: "Switch knob, on" },
  { foreground: "bg", background: "border-strong", kind: "non-text", use: "Switch knob, off" },
  {
    foreground: "border-strong",
    background: "bg",
    kind: "non-text",
    use: "Checkbox and RadioGroup outlines",
  },
  // Overlays and layout (#188)
  { foreground: "on-navy", background: "error-fg", kind: "text", use: "Button danger" },
  { foreground: "error-fg", background: "bg", kind: "text", use: "Button danger-outline" },
  {
    foreground: "error-fg",
    background: "error-bg",
    kind: "text",
    use: "Button danger-outline hover, compact error Notice",
  },
  { foreground: "navy-600", background: "sky-50", kind: "text", use: "Avatar initials" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "Avatar on navy, Dialog title" },
  // Ready-made avatars: the ink outline carries the drawing on every ground, so that a belt
  // shows on the gi whatever its colour. The knot of the black belt is drawn in grey.
  { foreground: "ink", background: "sky-300", kind: "non-text", use: "Avatar outline" },
  { foreground: "ink", background: "sky-200", kind: "non-text", use: "Avatar outline" },
  { foreground: "ink", background: "avatar-gi", kind: "non-text", use: "Avatar belt outline" },
  {
    foreground: "ink",
    background: "avatar-gi-shade",
    kind: "non-text",
    use: "Avatar belt outline in shade",
  },
  { foreground: "disabled", background: "belt-black", kind: "non-text", use: "Avatar black knot" },
  { foreground: "warning-fg", background: "bg", kind: "text", use: "SectionNav marker" },
  {
    foreground: "warning-fg",
    background: "surface",
    kind: "text",
    use: "SectionNav marker on hover",
  },
  { foreground: "navy-600", background: "surface", kind: "text", use: "SectionNav hover" },
  { foreground: "muted", background: "surface", kind: "text", use: "ReadOnlyField empty text" },
  // ReorderableList (#189)
  {
    foreground: "navy-600",
    background: "sky-50",
    kind: "non-text",
    use: "ReorderableList buttons on a moved row, drop line",
  },
  { foreground: "muted", background: "bg", kind: "non-text", use: "ReorderableList drag handle" },
  {
    foreground: "muted",
    background: "sky-50",
    kind: "text",
    use: "ReorderableList meta text on a moved row",
  },
  // FilterTable: headings, the sorted one on sky-50, rows under the pointer
  { foreground: "muted", background: "bg", kind: "text", use: "FilterTable heading" },
  { foreground: "navy-600", background: "sky-50", kind: "text", use: "FilterTable sorted heading" },
  { foreground: "ink", background: "surface", kind: "text", use: "FilterTable row hover, no rows" },
  { foreground: "navy-800", background: "bg", kind: "text", use: "Button text hover" },
  // FilterTable's selection: chosen rows on sky-50 and the navy bar with its button
  { foreground: "ink", background: "sky-50", kind: "text", use: "FilterTable chosen row" },
  {
    foreground: "muted",
    background: "sky-50",
    kind: "text",
    use: "FilterTable chosen row details",
  },
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "SelectionBar and button" },
  { foreground: "on-navy-muted", background: "navy-600", kind: "text", use: "SelectionBar hidden" },
  { foreground: "on-navy", background: "navy-800", kind: "text", use: "Button on navy hover" },
  // Registration (F4): ActingFor, PersonPicker, CategoryChooser, Steps and Card
  { foreground: "navy-800", background: "sky-50", kind: "text", use: "ActingFor" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "PersonPicker question" },
  { foreground: "ink", background: "sky-50", kind: "text", use: "PersonPicker chosen name" },
  { foreground: "muted", background: "sky-50", kind: "text", use: "PersonPicker chosen details" },
  { foreground: "neutral-fg", background: "neutral-bg", kind: "text", use: "PersonPicker mark" },
  {
    foreground: "success-fg",
    background: "success-bg",
    kind: "text",
    use: "CategoryChooser proposed mark",
  },
  { foreground: "success-fg", background: "bg", kind: "text", use: "CategoryChooser note" },
  { foreground: "navy-800", background: "sky-500", kind: "text", use: "Steps done number" },
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "Steps current number" },
  { foreground: "muted", background: "bg", kind: "text", use: "Steps upcoming number and names" },
  { foreground: "success-fg", background: "surface", kind: "text", use: "Card note" },
  { foreground: "ink", background: "surface", kind: "text", use: "Card title" },
  // Family (F4, F6): PersonCard, PeopleSection and the solid Avatar
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "Avatar solid initials" },
  { foreground: "navy-800", background: "sky-50", kind: "text", use: "StatusBadge info chip" },
  { foreground: "success-fg", background: "success-bg", kind: "text", use: "PersonCard message" },
  // Record statistics: Medal, StatTiles and BarList
  { foreground: "ink", background: "medal-gold", kind: "text", use: "Medal 1st" },
  { foreground: "ink", background: "medal-silver", kind: "text", use: "Medal 2nd" },
  { foreground: "ink", background: "medal-bronze", kind: "text", use: "Medal 3rd" },
  { foreground: "neutral-fg", background: "neutral-bg", kind: "text", use: "Medal, other places" },
  { foreground: "navy-600", background: "surface", kind: "text", use: "StatTiles value" },
  { foreground: "muted", background: "surface", kind: "text", use: "StatTiles label" },
  { foreground: "navy-600", background: "neutral-bg", kind: "non-text", use: "BarList bar" },
  // Results: the judogi bars, a match and the pool table
  { foreground: "judogi-blue", background: "bg", kind: "non-text", use: "MatchCard blue judogi" },
  {
    foreground: "judogi-blue",
    background: "sky-50",
    kind: "non-text",
    use: "MatchCard winner's blue judogi",
  },
  {
    foreground: "border-strong",
    background: "sky-50",
    kind: "non-text",
    use: "MatchCard winner's white judogi",
  },
  { foreground: "ink", background: "sky-50", kind: "text", use: "MatchCard winner" },
  { foreground: "muted", background: "sky-50", kind: "text", use: "MatchCard winner's club" },
  { foreground: "navy-600", background: "sky-50", kind: "text", use: "MatchCard winner's link" },
  {
    foreground: "success-fg",
    background: "success-bg",
    kind: "text",
    use: "PoolTable winning cell, ongoing MatchCard",
  },
  { foreground: "success-fg", background: "bg", kind: "non-text", use: "MatchCard ongoing border" },
  // VideoPlayer placeholder (the tatami label is large text on navy-800)
  { foreground: "on-navy", background: "navy-800", kind: "large-text", use: "VideoPlayer label" },
  {
    foreground: "on-navy-muted",
    background: "video-offline",
    kind: "text",
    use: "VideoPlayer notice",
  },
  { foreground: "on-navy", background: "navy-600", kind: "non-text", use: "VideoPlayer play icon" },
  // Page shell
  { foreground: "on-navy", background: "navy-600", kind: "text", use: "header links" },
  { foreground: "sky-500", background: "navy-600", kind: "non-text", use: "current nav underline" },
  { foreground: "on-navy", background: "navy-800", kind: "text", use: "footer text and links" },
  {
    foreground: "on-navy-muted",
    background: "navy-800",
    kind: "text",
    use: "footer secondary text",
  },
  { foreground: "sky-200", background: "navy-800", kind: "text", use: "footer link hover" },
  { foreground: "navy-600", background: "bg", kind: "text", use: "skip link" },
  // Focus indicators (styles.css)
  { foreground: "navy-600", background: "bg", kind: "non-text", use: "focus ring on white" },
  { foreground: "navy-600", background: "surface", kind: "non-text", use: "focus ring on panels" },
  { foreground: "sky-300", background: "navy-600", kind: "non-text", use: "focus ring on header" },
  { foreground: "sky-300", background: "navy-800", kind: "non-text", use: "focus ring on footer" },
];

/** Tokens never used for informative text on white (BR-UI-005). */
export const NEVER_TEXT_ON_WHITE = ["sky-500", "disabled"] as const;
