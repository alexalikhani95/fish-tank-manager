import { useId } from "react";

// A drawn planted tank, 400 × 230. Its colours belong to the drawing, not the theme.
const SAND = 205;

/** A stem with a pair of leaves every 9 units, as one path. */
function stem(x: number, height: number) {
  let path = `M${x - 1} ${SAND}L${x - 3} ${SAND - height}h2L${x + 1} ${SAND}z`;
  for (let up = 10; up < height; up += 9) {
    const y = SAND - up;
    const w = 12 + ((x + up) % 6);
    for (const side of [-w, w])
      path += `M${x} ${y}q${side * 0.3}-10 ${side}-7q${-side * 0.3} 8 ${-side} 7z`;
  }
  return path;
}
const stems = (...all: [x: number, height: number][]) =>
  all.map(([x, height]) => stem(x, height)).join("");

/** A tuft of nine blades, as one stroked path. */
function grass(x: number, height: number) {
  let path = "";
  for (let i = 0; i < 9; i++) {
    const tip = height * (0.7 + ((i * 5) % 9) / 22);
    path += `M${x + i * 3} 208q0-${height * 0.6} ${((i * 7) % 9) * 5 - 20}-${tip}`;
  }
  return path;
}

const far = stems(
  ...[92, 128, 76, 118, 98, 134, 84, 122, 104].map(
    (height, i): [number, number] => [18 + i * 46, height],
  ),
);
const dark = stems([292, 78], [322, 64]);
const mid = stems([64, 74], [94, 98], [124, 66]);
const light = stems([79, 104], [109, 82], [306, 90], [336, 70]);
const tallGrass = grass(18, 120) + grass(330, 135);
const tufts = [6, 52, 101, 148, 176, 219, 262, 305, 352]
  .map((x, i) => grass(x, 11 + (i % 3) * 4))
  .join("");
const fish = [
  [136, 84],
  [172, 66],
  [168, 104],
  [204, 88],
  [214, 122],
  [238, 70],
  [248, 104],
  [282, 86],
  [300, 116],
];

/** The drawn tank shown where there is no Photo. Decorative; size it with `className`. */
export function TankScene({ className }: { className?: string }) {
  const water = useId();
  return (
    <svg
      viewBox="0 0 400 230"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={className}
    >
      <linearGradient id={water} x2="0" y2="1">
        <stop stopColor="#bfe3ec" />
        <stop offset="1" stopColor="#3f8fa6" />
      </linearGradient>
      <path d="M0 0h400v230H0z" fill={`url(#${water})`} />
      <path d={far} fill="#1f5a45" opacity=".38" />
      <path
        d={tallGrass}
        fill="none"
        stroke="#3c8a55"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path d={dark} fill="#1f5a45" />
      <path d={mid} fill="#3c8a55" />
      <path d={light} fill="#8fb653" />
      <path
        d="M128 212Q150 158 190 168Q214 128 250 172Q282 176 290 212z"
        fill="#4b5a5c"
      />
      <path
        d="M150 200Q168 168 190 172Q196 190 182 212zM214 160Q232 146 248 176L236 200z"
        fill="#67797d"
      />
      <path d="M0 204Q110 190 200 205T400 200V230H0z" fill="#b79f78" />
      <path
        d={tufts}
        fill="none"
        stroke="#8fb653"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M0 214Q120 204 220 215T400 211V230H0z" fill="#a28a64" />
      {fish.map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path d="M-10 0l-7-5v10z" fill="#e5532d" opacity=".7" />
          <path d="M-11 0Q0-7 12 0Q0 7-11 0z" fill="#2b4a55" />
          <path d="M-9 1Q0 6 9 1.5z" fill="#e5532d" />
          <path
            d="M-9-1Q0-4 10-.5"
            fill="none"
            stroke="#4fe0ef"
            strokeWidth="2.2"
          />
          <circle cx="8" cy="-1" r="1.1" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}
