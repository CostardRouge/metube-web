// A cover drawn for a download that has no picture of its own (anything that
// is not YouTube, and the whole demo library): a small poster in full colour,
// since watching is what turns a picture blue. The same for the same id every
// time; a change to the drawing takes a new ?v= in library.ts. Pure.

import { createHash } from "node:crypto";

const TINTS = ["#f4b92f", "#1f7f63", "#e8573a", "#f0a3bd", "#5b3f9e", "#f1e3c4"];
const DEEP = ["#d8432b", "#f3c94b", "#5a1f4a", "#c3264f", "#f58a5b", "#17806f"];
const INK = "#1c1426";
const PAPER = "#fff8e8";

/** Deterministic numbers in [0, 1) from an id. */
function dice(id: string): () => number {
  let pool = createHash("sha256").update(id).digest();
  let at = 0;
  return () => {
    if (at + 2 > pool.length) {
      pool = createHash("sha256").update(pool).digest();
      at = 0;
    }
    const n = pool.readUInt16BE(at) / 65536;
    at += 2;
    return n;
  };
}

export function coverSvg(id: string): string {
  const roll = dice(id);
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)] as T;
  const hue = Math.floor(roll() * TINTS.length);
  const ground = TINTS[hue] as string;
  const main = DEEP[hue] as string;
  const other = DEEP[(hue + 1 + Math.floor(roll() * (DEEP.length - 1))) % DEEP.length] as string;
  const n = (min: number, max: number) => Math.round(min + roll() * (max - min));
  const shapes: string[] = [];

  // A large disc or half-disc, the poster's sun.
  const cx = n(70, 250);
  const cy = n(50, 130);
  const r = n(42, 78);
  shapes.push(roll() < 0.5 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${main}"/>` : `<path d="M${cx - r} ${cy}a${r} ${r} 0 0 1 ${r * 2} 0z" fill="${main}"/>`);

  // A band or a block behind or across it.
  const kind = pick(["band", "block", "rings", "steps"]);
  if (kind === "band") shapes.push(`<rect x="0" y="${n(96, 140)}" width="320" height="${n(14, 34)}" fill="${other}"/>`);
  if (kind === "block") shapes.push(`<rect x="${n(10, 200)}" y="${n(20, 90)}" width="${n(60, 110)}" height="${n(60, 110)}" fill="${other}" transform="rotate(${n(-18, 18)} 160 90)"/>`);
  if (kind === "rings") for (let i = 1; i <= 3; i++) shapes.push(`<circle cx="${cx}" cy="${cy}" r="${r + i * 14}" fill="none" stroke="${INK}" stroke-width="1.5" opacity="${0.5 - i * 0.1}"/>`);
  if (kind === "steps") for (let i = 0; i < 4; i++) shapes.push(`<rect x="${200 + i * 26}" y="${150 - i * 22}" width="26" height="${30 + i * 22}" fill="${i % 2 ? other : INK}"/>`);

  // Ink: a line, a small disc, a quarter.
  const ink = pick(["line", "dot", "quarter"]);
  if (ink === "line") shapes.push(`<path d="M${n(0, 60)} ${n(120, 170)}L${n(240, 320)} ${n(20, 80)}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`);
  if (ink === "dot") shapes.push(`<circle cx="${n(40, 280)}" cy="${n(30, 150)}" r="${n(8, 16)}" fill="${INK}"/>`);
  if (ink === "quarter") shapes.push(`<path d="M0 180V${n(90, 130)}a${n(60, 90)} ${n(60, 90)} 0 0 1 ${n(70, 110)} ${n(50, 90)}z" fill="${INK}"/>`);

  shapes.push(`<circle cx="${n(24, 296)}" cy="${n(20, 160)}" r="5" fill="${PAPER}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice"><rect width="320" height="180" fill="${ground}"/>${shapes.join("")}</svg>`;
}
