// The ready-made avatars (design-system.md §5, BR-REC-007, BR-REC-022). Original drawings on a
// 120 × 120 grid; the Avatar component cuts them to a circle. Every colour is a token.
import type { ReactNode } from "react";

export const AVATAR_NAMES = ["gi", "short-hair", "ponytail", "fox", "bear"] as const;
/** The name stored as `avatar:<name>` (features/competitor-record.md §3). */
export type AvatarName = (typeof AVATAR_NAMES)[number];

export const BELT_COLOURS = [
  "white",
  "yellow",
  "orange",
  "green",
  "blue",
  "brown",
  "black",
] as const;
export type BeltColour = (typeof BELT_COLOURS)[number];

const BELT_FILL: Record<BeltColour, string> = {
  white: "fill-belt-white",
  yellow: "fill-belt-yellow",
  orange: "fill-belt-orange",
  green: "fill-belt-green",
  blue: "fill-belt-blue",
  brown: "fill-belt-brown",
  black: "fill-belt-black",
};

const RAYS =
  "M60 49 L190 46 L187 77ZM60 49 L179 102 L170 118ZM60 49 L154 139 L130 159ZM60 49 L106 171 L89 176ZM60 49 L63 179 L32 176ZM60 49 L7 168 L-9 159ZM60 49 L-30 143 L-50 119ZM60 49 L-62 95 L-67 78ZM60 49 L-70 52 L-67 21ZM60 49 L-59 -4 L-50 -20ZM60 49 L-34 -41 L-10 -61ZM60 49 L14 -73 L31 -78ZM60 49 L57 -81 L88 -78ZM60 49 L113 -70 L129 -61ZM60 49 L150 -45 L170 -21ZM60 49 L182 3 L187 20Z";

/** Draws its content twice, the second time as in a mirror. */
function Mirrored({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="matrix(-1 0 0 1 120 0)">{children}</g>
    </>
  );
}

function Knot({ belt, transform }: { belt: BeltColour; transform: string }) {
  const fill = BELT_FILL[belt];
  // The ink outline doesn't show on a black belt, so its knot is drawn with a grey line.
  const black = belt === "black";
  const line = black ? "stroke-disabled" : "stroke-ink";
  return (
    <g transform={transform}>
      <path className={fill} d="M-3 4 L-15 25 L-5 30 L5 7Z" />
      <path className={fill} d="M3 4 L15 25 L5 30 L-5 7Z" />
      {black && (
        <path className={`fill-none ${line}`} strokeWidth="1.6" d="M-1 9 L-5 18M1 9 L5 18" />
      )}
      <path
        className={`${fill} ${line}`}
        strokeWidth={black ? 1.8 : undefined}
        d="M-8 -8 Q0 -11 9 -7 Q12 1 8 9 Q0 11 -8 8 Q-12 0 -8 -8Z"
      />
      <path className={`fill-none ${line}`} strokeWidth="1.8" d="M-9 -2 Q0 -5 10 2" />
    </g>
  );
}

function Gi({ belt }: { belt: BeltColour }) {
  return (
    <>
      <path
        className="fill-avatar-gi"
        d="M42 20 L22 29 L6 64 L25 74 L33 58 L31 104 Q60 111 89 104 L87 58 L95 74 L114 64 L98 29 L78 20 Q60 28 42 20Z"
      />
      <path className="fill-none" d="M33 58 L36 44M87 58 L84 44" />
      <path className="fill-avatar-gi-shade stroke-none" d="M46 22 Q60 28 74 22 L60 48Z" />
      <path className="fill-bg" d="M42 20 L33 24 L66 72 L80 72Z" />
      <path className="fill-bg" d="M78 20 L87 24 L54 72 L40 72Z" />
      <path className="fill-avatar-gi-shade stroke-none" d="M32 81 H88 V86 H32Z" />
      <path className="fill-none" d="M71 82 L74 106M87 58 L89 104M33 58 L31 104" />
      <path className={BELT_FILL[belt]} d="M32 68 H88 V81 H32Z" />
      <Knot belt={belt} transform="translate(60 75) scale(1.05)" />
    </>
  );
}

/** The shoulders of a character. `neck` is the fill of what shows between the lapels. */
function Shoulders({ belt, neck }: { belt: BeltColour; neck: string }) {
  return (
    <g transform="translate(60 0) scale(.92) translate(-60 0)">
      <path className="fill-avatar-gi" d="M44 72 Q26 73 18 86 L4 134 H116 L102 86 Q94 73 76 72Z" />
      <path
        className="fill-avatar-gi-shade stroke-none"
        d="M88 76 Q96 78 100 87 L114 134 H90 L86 100Z"
      />
      <path className={`${neck} stroke-none`} d="M46 68 L60 92 L74 68Z" />
      <path className="fill-bg" d="M47 70 L38 73 L64 101 H80Z" />
      <path className="fill-bg" d="M73 70 L82 73 L56 101 H40Z" />
      <path className={BELT_FILL[belt]} d="M30 98 H90 V109 H30Z" />
      <path className="fill-none" d="M30 92 L26 134M90 92 L94 134" />
      <Knot belt={belt} transform="translate(60 103) scale(.86)" />
    </g>
  );
}

/** Both eyes: `x`, `y` is the centre of the left one. */
function Eyes({ x, y, iris, pupil }: { x: number; y: number; iris: string; pupil: string }) {
  return (
    <Mirrored>
      <g transform={`translate(${String(x)} ${String(y)})`}>
        <g className="stroke-none">
          <ellipse className="fill-bg" rx="7.4" ry="9.6" />
          <ellipse className={pupil} cx=".6" cy=".6" rx="6" ry="8.6" />
          <circle className={iris} cx=".6" cy="4.2" r="4.4" />
          <circle className="fill-bg" cx="-1.8" cy="-3.6" r="2.7" />
          <circle className="fill-bg" cx="3" cy="3.6" r="1.4" />
        </g>
        <path className="fill-none" strokeWidth="3.4" d="M-9 -5 Q-4 -12 4 -10.5 Q8 -9 8.5 -5" />
      </g>
    </Mirrored>
  );
}

interface JudokaProps {
  belt: BeltColour;
  iris: string;
  pupil: string;
  /** Hair behind the head. */
  back?: ReactNode;
  /** Hair over the forehead. */
  children: ReactNode;
}

function Judoka({ belt, iris, pupil, back, children }: JudokaProps) {
  return (
    <>
      <Shoulders belt={belt} neck="fill-avatar-skin-shade" />
      <g transform="translate(60 72) scale(.92) translate(-60 -76)">
        {back}
        <path className="fill-avatar-skin-shade stroke-none" d="M51 62 V73 L60 86 L69 73 V62Z" />
        <path
          className="fill-avatar-skin"
          d="M33 34 Q31 56 42 66 Q52 75 60 75 Q68 75 78 66 Q89 56 87 34 Q80 16 60 16 Q40 16 33 34Z"
        />
        <path
          className="fill-avatar-skin-shade stroke-none"
          d="M36 36 Q60 28 84 36 L85 43 Q72 37 60 42 Q48 37 35 43Z"
        />
        <Eyes x={47} y={53} iris={iris} pupil={pupil} />
        <Mirrored>
          <ellipse className="fill-avatar-blush stroke-none" cx="45.5" cy="65" rx="4" ry="2.2" />
        </Mirrored>
        <path className="fill-none" strokeWidth="2.2" d="M56 68 Q60 71 64 68" />
        {children}
      </g>
    </>
  );
}

function ShortHair({ belt }: { belt: BeltColour }) {
  return (
    <Judoka belt={belt} iris="fill-avatar-eye-blue" pupil="fill-avatar-eye-navy">
      <path
        className="fill-avatar-hair-dark"
        d="M30 50 Q24 40 27 30 L17 30 Q24 21 32 18 L27 8 Q38 9 45 11 L49 1 Q58 6 63 10 L75 3 Q75 9 76 13 L90 12 Q87 17 87 21 Q97 25 101 33 L92 33 Q96 42 90 50 Q88 42 82 35 L79 44 Q72 38 69 30 L62 43 Q55 38 53 30 L45 44 Q41 40 40 34 Q33 41 30 50Z"
      />
      <path
        className="fill-avatar-hair-dark-shine stroke-none"
        d="M36 25 Q46 17 56 18 Q48 22 42 29Z M66 18 Q76 19 82 26 Q74 24 68 24Z"
      />
    </Judoka>
  );
}

function Ponytail({ belt }: { belt: BeltColour }) {
  return (
    <Judoka
      belt={belt}
      iris="fill-avatar-eye-green"
      pupil="fill-avatar-eye-green-dark"
      back={
        <>
          <path
            className="fill-avatar-hair-red"
            d="M82 22 Q104 8 112 28 Q117 48 104 66 Q104 54 98 48 Q92 38 82 32Z"
          />
          <path className="fill-none stroke-avatar-hair-tie" strokeWidth="7" d="M84 20 L90 32" />
        </>
      }
    >
      <path
        className="fill-avatar-hair-red"
        d="M29 60 Q24 38 32 25 Q42 9 60 9 Q78 9 88 25 Q96 38 91 60 Q86 52 85 40 Q78 38 74 29 Q71 38 62 42 Q63 35 61 29 Q54 40 36 42 Q34 52 29 60Z"
      />
      <path
        className="fill-avatar-hair-red-shine stroke-none"
        d="M40 24 Q50 15 64 15 Q54 20 46 28Z"
      />
    </Judoka>
  );
}

const ANIMAL_HEAD = "translate(60 72) scale(.86) translate(-60 -75)";

function Fox({ belt }: { belt: BeltColour }) {
  return (
    <>
      <Shoulders belt={belt} neck="fill-bg" />
      <g transform={ANIMAL_HEAD} strokeWidth="3.3">
        <path
          className="fill-avatar-fox"
          d="M26 0 Q42 9 48 19 Q60 14 72 19 Q78 9 94 0 Q100 24 93 40 Q96 49 104 55 L93 57 L95 64 L84 63 Q74 76 60 76 Q46 76 36 63 L25 64 L27 57 L16 55 Q24 49 27 40 Q20 24 26 0Z"
        />
        <Mirrored>
          <path
            className="fill-avatar-fur-dark stroke-none"
            d="M30 8 Q39 14 43 23 Q35 26 31 35 Q27 21 30 8Z"
          />
        </Mirrored>
        <path
          className="fill-avatar-fox-shade stroke-none"
          d="M78 26 Q90 40 82 62 L92 62 L90 56 L99 54 Q92 48 90 40 Q94 26 92 12 Q84 14 78 26Z"
        />
        <Mirrored>
          <path
            className="fill-bg stroke-none"
            d="M27 60 L36 60 Q46 74 60 74.3 V62 Q48 66 42 58 Q34 56 27 60Z"
          />
        </Mirrored>
        <path
          className="fill-bg"
          strokeWidth="2"
          d="M50 18 L55 32 L60 23 L65 33 L70 18 Q60 14 50 18Z"
        />
        <Eyes x={44} y={48} iris="fill-avatar-eye-amber" pupil="fill-avatar-fur-dark" />
        <path className="fill-ink" strokeWidth="1.6" d="M56.5 60 H63.5 L60 63.5Z" />
        <path className="fill-none" strokeWidth="2.2" d="M54 67 Q57 69.5 60 66.5 Q63 69.5 66 67" />
        <Mirrored>
          <path className="fill-none" strokeWidth="3" d="M32 32 L46 33" />
        </Mirrored>
      </g>
    </>
  );
}

function Bear({ belt }: { belt: BeltColour }) {
  return (
    <>
      <Shoulders belt={belt} neck="fill-avatar-muzzle" />
      <g transform={ANIMAL_HEAD} strokeWidth="3.3">
        <Mirrored>
          <circle className="fill-avatar-bear" cx="32" cy="19" r="12" />
          <circle className="fill-avatar-muzzle stroke-none" cx="32.5" cy="20" r="6" />
        </Mirrored>
        <path
          className="fill-avatar-bear"
          d="M50 14 L46 6 L56 9 L61 1 L66 9 L75 7 L71 14 Q92 22 95 44 Q99 50 96 56 L89 57 L88 64 L80 64 Q72 76 60 76 Q48 76 40 64 L32 64 L31 57 L24 56 Q21 50 25 44 Q28 22 50 14Z"
        />
        <path
          className="fill-avatar-bear-shade stroke-none"
          d="M77 18 Q91 36 82 63 L87 62.5 L88 55.5 L94.5 54.5 Q96 50 93.5 45 Q90 26 77 18Z"
        />
        <ellipse className="fill-avatar-muzzle stroke-none" cx="60" cy="64" rx="14.5" ry="10" />
        <Eyes x={43} y={47} iris="fill-avatar-fox" pupil="fill-avatar-fur-dark" />
        <Mirrored>
          <path className="fill-none" strokeWidth="3" d="M33 33 Q39 28 47 32" />
        </Mirrored>
        <ellipse className="fill-ink stroke-none" cx="60" cy="59.5" rx="4.8" ry="3.4" />
        <circle className="fill-bg stroke-none" cx="58.4" cy="58.6" r="1.1" />
        <path
          className="fill-none"
          strokeWidth="2.2"
          d="M60 62 V66 M54 66.5 Q57 69.5 60 66 Q63 69.5 66 66.5"
        />
      </g>
    </>
  );
}

const PICTURES = { gi: Gi, "short-hair": ShortHair, ponytail: Ponytail, fox: Fox, bear: Bear };

/** The background: plain for the gi, speed lines behind the characters. */
const BACKGROUNDS: Record<AvatarName, [ground: string, rays: string | null]> = {
  gi: ["fill-sky-300", null],
  "short-hair": ["fill-sky-200", "fill-sky-50"],
  ponytail: ["fill-sky-200", "fill-sky-50"],
  fox: ["fill-sky-300", "fill-sky-200"],
  bear: ["fill-sky-300", "fill-sky-200"],
};

export function AvatarPicture({ name, belt }: { name: AvatarName; belt: BeltColour }) {
  const Picture = PICTURES[name];
  const [ground, rays] = BACKGROUNDS[name];
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="size-full">
      <path className={ground} d="M0 0 H120 V120 H0Z" />
      {rays && <path className={rays} d={RAYS} />}
      <g className="stroke-ink" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <Picture belt={belt} />
      </g>
    </svg>
  );
}
