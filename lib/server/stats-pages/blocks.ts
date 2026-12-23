import { DESIGN_COLORS, STATUS_COLORS } from "@/typings/constants";
import type { ItemDesigns, ItemStatus } from "@/typings/types";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🧱 BLOCKS — what a stats page is made of, ready for the app to draw  ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// Text arrives formatted. Only charts and maps carry raw numbers.
export type Tone = "good" | "bad" | "warn" | "neutral";
export type Tile = { label: string; value: string; sub?: string; tone?: Tone; open?: string };
export type Cell = { text: string; sub?: string; tone?: Tone; color?: string; status?: boolean; swatch?: string[]; quiet?: boolean };
export type Column = { title: string; right?: boolean };
export type Point = { date: string; value: number | null };
// How a chart writes a value: "$12", "1.2k sq", "95%".
export type ValueFormat = { before?: string; after?: string; short?: boolean };
export type Series = { key: string; label: string; color: string; values: (number | null)[]; format: ValueFormat };

export type Block =
  | { kind: "tiles"; tiles: Tile[] }
  | { kind: "line"; title: string; color: string; points: Point[]; format: ValueFormat; top?: number; empty: string }
  | { kind: "combined"; title: string; dates: string[]; series: Series[] }
  | { kind: "bars"; title: string; bars: { label: string; detail: string; value: number; line?: number }[]; color: string; lineColor?: string; barName?: string; lineName?: string; empty: string }
  | { kind: "meters"; title: string; rows: { label: string; detail: string; share: number; color: string; tinted?: boolean }[]; empty: string }
  | { kind: "cards"; title: string; cards: { title: string; value: string; unit?: string; detail?: string; share?: number; color: string; swatch?: string[] }[]; empty: string }
  | { kind: "table"; title: string; count?: string; columns: Column[]; rows: Cell[][]; empty: string }
  | { kind: "parts"; parts: { label: string; earned: number; weight: number; color: string }[]; lost: number }
  | { kind: "grades"; grades: { label: string; earned: string; weight: string; share: number; tone: Tone; actual: string; target: string; hint: string }[] }
  | { kind: "heat"; start: string; values: number[]; top: number }
  | { kind: "map"; states: { state: string; count: number; detail: string }[] }
  | { kind: "goals"; goals: { key: string; label: string; unit: string; target: number; actual: number | null; hint?: string }[] }
  | { kind: "report"; title: string; badge?: string; tone: Tone; text: string; tiles: Tile[]; notes: string[] }
  | { kind: "text"; title?: string; lines: string[]; quiet?: boolean };

export type Choice = { key: string; label: string; group?: string };
export type StatsPage = {
  eyebrow: string;
  headline: string;
  unit?: string;
  tone?: Tone;
  // Drawn large, the way the website shows a page's main number.
  big?: boolean;
  notes?: string[];
  // The picker beside the title. "range" is a time window.
  choices?: { value: string; options: Choice[] };
  blocks: Block[];
};

// The website's Tailwind colors, as the app needs them.
const TAILWIND: Record<string, string> = {
  "gray-400": "#9ca3af",
  "yellow-500": "#eab308",
  "orange-600": "#ea580c",
  "red-500": "#ef4444",
  "lime-300": "#bef264",
  "green-600": "#16a34a",
};
const PLAIN = "#94a3b8";
const SWATCH_MAX_COLORS = 8;

export const statusColor = (status: string) => TAILWIND[STATUS_COLORS[status as ItemStatus]] ?? PLAIN;
export const statusCell = (status: string): Cell => ({ text: status, color: statusColor(status), status: true });

export function designSwatch(design: string): string[] {
  const palette = DESIGN_COLORS[design as ItemDesigns];
  if (!palette) return [];
  return [...new Set(Object.values(palette).map((c) => c.hex))].slice(0, SWATCH_MAX_COLORS);
}

export const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
export const signed = (n: number, text: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${text}`;
export const dollars = (n: number, digits = 0) => `$${n.toFixed(digits)}`;
export const dayText = (key: string, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
