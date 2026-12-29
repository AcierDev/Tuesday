// The charts of the Stats section, drawn as SVG to look like the Mac's.
import type { ComponentChildren } from "preact";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { dated } from "./calendar.ts";
import { days } from "./days.ts";
import { C, Glass, H, hex, Press, Spacer, T, white } from "./kit.tsx";
import { ceilingOf, formatted, marksOf, runsOf, ticksOf, whole, type Bars, type Line, type Place, type Series } from "./stats.ts";
import STATES from "./us-states.json";

const TONES: Record<string, string> = { good: hex(0x34d399), bad: hex(0xf87171), warn: hex(0xfbbf24) };
export const toneOf = (name?: string | null) => (name ? TONES[name] : undefined);

/** A titled panel on a stats page. */
export const StatsCard = ({ title, note, children }: { title?: string | null; note?: string | null; children: ComponentChildren }) => <Glass r={16} pad={16} gap={11}>
  {(title || note) && <H gap={10} align="baseline" h={18} style={{ flex: "none" }}>{title && <T size={14} weight={600} lines={1}>{title}</T>}<Spacer />{note && <T size={12.5} color={C.quiet} lines={1} mono>{note}</T>}</H>}{children}</Glass>;
export const Empty = ({ text }: { text: string }) => <T size={13.5} color={C.quiet} style={{ padding: "5px 0" }}>{text}</T>;

const LOOK = { height: 250, axis: 17, marks: 7, sideMarks: 3, weeks: 90, bar: 0.64, corner: 3, gap: 5, inset: 4, letter: 6.4 }, SATURDAY = 7;
/** Radius of a dot. The hovered one is larger. */
const DOT = { alone: 3.4, small: 2.6, bar: 2.9, shared: 4, on: 4.4 };
function useWidth() {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const read = () => { const next = box.current?.clientWidth ?? 0; if (next) setWidth(next); }, watch = new ResizeObserver(read);
    read(); watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return { box, width };
}
type Spot = [spot: number | null, set: (spot: number | null) => void];
type Frame = { left: number; right: number; bottom: number; x: (at: number) => number; y: (share: number) => number };
/** The space a chart is drawn in, following the pointer across it. `from` and `to` are the ends of the bottom scale. */
function Plot({ count, from, to, side = [], far = [], spot: [spot, setSpot], label, children }: { count: number; from: number; to: number; side?: string[]; far?: string[]; spot: Spot; label: string; children: (frame: Frame) => ComponentChildren }) {
  const { box, width } = useWidth(), room = (labels: string[]) => (labels.length ? Math.max(...labels.map((one) => one.length)) * LOOK.letter + LOOK.gap : 0);
  const left = room(side), right = Math.max(left + 1, width - room(far)), bottom = LOOK.height - LOOK.axis, x = (at: number) => left + (at - from) / (to - from) * (right - left);
  const follow = (event: MouseEvent) => {
    const at = Math.round(from + (event.clientX - box.current!.getBoundingClientRect().left - left) / (right - left) * (to - from)), next = at >= 0 && at < count ? at : null;
    if (next !== spot) setSpot(next);
  };
  return <div ref={box} class="stat-plot" style={{ height: LOOK.height }} onMouseMove={follow} onMouseLeave={() => setSpot(null)}>{!!width && <svg width={width} height={LOOK.height} role="img" aria-label={label}>{children({ left, right, bottom, x, y: (share) => bottom * (1 - share) })}</svg>}</div>;
}
/** A smooth line that never rises above or dips below its points. */
function curve(points: [x: number, y: number][]) {
  const slope = (at: number) => (points[at + 1][1] - points[at][1]) / (points[at + 1][0] - points[at][0]), last = points.length - 1;
  if (last < 1) return "";
  const ends = points.map((_, at) => {
    if (at === 0 || at === last) return null;
    const a = slope(at - 1), b = slope(at), before = points[at][0] - points[at - 1][0], after = points[at + 1][0] - points[at][0], mean = (a * after + b * before) / (before + after);
    return (Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), 0.5 * Math.abs(mean)) || 0;
  });
  const tilt = (at: number): number => ends[at] ?? (last === 1 ? slope(0) : at === 0 ? (3 * slope(0) - ends[1]!) / 2 : (3 * slope(last - 1) - ends[last - 1]!) / 2);
  return points.slice(1).map(([x, y], at) => { const [fromX, fromY] = points[at], third = (x - fromX) / 3; return `C${fromX + third},${fromY + third * tilt(at)} ${x - third},${y - third * tilt(at + 1)} ${x},${y}`; }).join("");
}
const Weeks = ({ dates, frame: { x, bottom }, opacity }: { dates: string[]; frame: Frame; opacity: number }) => <>{dates.length <= LOOK.weeks && dates.map((date, at) => at > 0 && days.weekday(date) === SATURDAY && <line key={at} x1={x(at)} x2={x(at)} y1={0} y2={bottom} stroke={white(opacity)} />)}</>;
const Grid = ({ top, ticks, text, frame: { left, right, y } }: { top: number; ticks: number[]; text: (tick: number) => string; frame: Frame }) => <>{ticks.map((tick) => <g key={tick}><line x1={left} x2={right} y1={y(tick / top)} y2={y(tick / top)} stroke={white(0.08)} stroke-dasharray="3 3" /><text class="stat-axis" x={left - LOOK.gap} y={y(tick / top)} dy=".35em" text-anchor="end">{text(tick)}</text></g>)}</>;
/** Names along the bottom. With `ends`, the first and last stay inside the chart. */
const Along = ({ count, name, ends, frame: { x, bottom } }: { count: number; name: (at: number) => string; ends?: boolean; frame: Frame }) => <>{marksOf(count, LOOK.marks).map((at) => { const first = ends && at === 0, last = ends && !first && at === count - 1;
  return <text key={at} class="stat-axis" x={x(at) + (first ? LOOK.inset : last ? -LOOK.inset : 0)} y={bottom + LOOK.axis / 2 + 2} dy=".35em" text-anchor={first ? "start" : last ? "end" : "middle"}>{name(at)}</text>; })}</>;
const Rule = ({ at, frame: { x, bottom } }: { at: number; frame: Frame }) => <line x1={x(at)} x2={x(at)} y1={0} y2={bottom} stroke={white(0.25)} stroke-dasharray="2 3" />;

export function LineCard({ line }: { line: Line }) {
  const [at, setSpot] = useState<number | null>(null), id = useId(), { points, color } = line, spot = at !== null && at < points.length ? at : null, runs = runsOf(points.map((one) => one.value)), found = points.flatMap((one) => one.value ?? []);
  const top = line.top ?? ceilingOf(found), ticks = ticksOf(top), text = (value: number) => formatted(line.format, value), value = spot === null ? null : points[spot].value;
  return <StatsCard title={line.title} note={spot === null ? null : `${dated(points[spot].date)}: ${value === null ? "no data" : text(value)}`}>{!runs.length ? <Empty text={line.empty} /> :
    <Plot count={points.length} from={0} to={Math.max(1, points.length - 1)} side={ticks.map(text)} spot={[spot, setSpot]} label={line.title}>{(frame) => { const { x, y, bottom } = frame; return <>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color={color} stop-opacity=".3" /><stop offset="1" stop-color={color} stop-opacity=".02" /></linearGradient></defs>
      <Grid top={top} ticks={ticks} text={text} frame={frame} /><Weeks dates={points.map((one) => one.date)} frame={frame} opacity={0.06} />
      {runs.map((run) => { const spots = run.map((one): [number, number] => [x(one.index), y(one.value / top)]), [first] = spots, end = spots[spots.length - 1], path = curve(spots);
        return run.length === 1 ? <circle key={run[0].index} cx={first[0]} cy={first[1]} r={DOT.alone} fill={color} /> : <g key={run[0].index}><path d={`M${first[0]},${bottom}L${first}${path}L${end[0]},${bottom}Z`} fill={`url(#${id})`} /><path class="stat-line" d={`M${first}${path}`} stroke={color} /></g>; })}
      {spot !== null && value !== null && <><Rule at={spot} frame={frame} /><circle cx={x(spot)} cy={y(value / top)} r={DOT.on} fill={color} /></>}
      <Along count={points.length} name={(one) => days.label(points[one].date)} ends frame={frame} /></>; }}</Plot>}</StatsCard>;
}

/** Room above the highest line. */
const HEADROOM = 1.02;
/** Several lines, each drawn to its own height so their shapes can be compared. */
export function CombinedCard({ title, dates, series }: { title: string; dates: string[]; series: Series[] }) {
  const [hidden, setHidden] = useState<string[]>([]), [at, setSpot] = useState<number | null>(null), spot = at !== null && at < dates.length ? at : null;
  return <StatsCard title={title} note={spot === null ? "Each line has its own scale. Point at a day for its numbers." : dated(dates[spot])}>
    <Plot count={dates.length} from={0} to={Math.max(1, dates.length - 1)} spot={[spot, setSpot]} label={title}>{(frame) => { const { x, y } = frame; return <><Weeks dates={dates} frame={frame} opacity={0.07} />
      {series.filter((one) => !hidden.includes(one.key)).map(({ key, color, values }) => { const top = Math.max(0, ...values.map((value) => value ?? 0)) || 1, height = (value: number) => y(value / top / HEADROOM), here = spot === null ? null : values[spot];
        return <g key={key}>{runsOf(values).map((run) => (run.length === 1 ? <circle key={run[0].index} cx={x(run[0].index)} cy={height(run[0].value)} r={DOT.small} fill={color} /> : <path key={run[0].index} class="stat-line" d={`M${x(run[0].index)},${height(run[0].value)}${curve(run.map((one) => [x(one.index), height(one.value)]))}`} stroke={color} />))}
          {spot !== null && here !== null && here !== undefined && <circle cx={x(spot)} cy={height(here)} r={DOT.shared} fill={color} />}</g>; })}
      {spot !== null && <Rule at={spot} frame={frame} />}<Along count={dates.length} name={(one) => days.label(dates[one])} ends frame={frame} /></>; }}</Plot>
    <div class="stat-keys">{series.map(({ key, label, color, values, format }) => { const off = hidden.includes(key), value = spot === null ? values.findLast((one) => one !== null) : values[spot];
      return <Press key={key} on={!off} help={`${off ? "Show" : "Hide"} ${label}`} style={{ opacity: off ? 0.5 : 1, padding: "4px 0" }} onClick={() => setHidden(off ? hidden.filter((one) => one !== key) : [...hidden, key])}>
        <H gap={7} size={12.5} style={{ whiteSpace: "nowrap" }}><i class="stat-key" style={{ background: off ? undefined : color, boxShadow: `inset 0 0 0 2px ${color}` }} /><T weight={500} style={{ textDecoration: off ? "line-through" : undefined }}>{label}</T><T color={C.quiet} mono>{value === null || value === undefined ? "—" : formatted(format, value)}</T></H></Press>; })}</div></StatsCard>;
}

const STEPS = [[Math.sqrt(50), 10], [Math.sqrt(10), 5], [Math.SQRT2, 2]];
/** Round steps up the far side, about as many as the Mac picks. */
function sideTicks(top: number) {
  const rough = top / LOOK.sideMarks, power = 10 ** Math.floor(Math.log10(rough)), step = power * (STEPS.find(([least]) => rough / power >= least)?.[1] ?? 1);
  return Array.from({ length: Math.floor(top / step + 1e-9) + 1 }, (_, at) => at * step);
}
export function BarsCard({ data }: { data: Bars }) {
  const [at, setSpot] = useState<number | null>(null), { bars, color, lineColor } = data, spot = at !== null && at < bars.length ? at : null, top = ceilingOf(bars.map((one) => one.value)), lineTop = ceilingOf(bars.flatMap((one) => one.line ?? [])), ticks = ticksOf(top);
  const far = lineColor ? sideTicks(top) : [], farText = (tick: number) => (tick / top * lineTop).toLocaleString("en-US", { maximumFractionDigits: 1 });
  const key = (fill: string, name: string, opacity?: number) => <H gap={6} size={12} color={C.quiet}><i class="stat-key" style={{ background: fill, opacity }} />{name}</H>;
  return <StatsCard title={data.title} note={spot === null ? null : bars[spot].detail}>{!bars.some((one) => one.value > 0) ? <Empty text={data.empty} /> : <>
    <Plot count={bars.length} from={-0.5} to={bars.length - 0.5} side={ticks.map(whole)} far={far.map(farText)} spot={[spot, setSpot]} label={data.title}>{(frame) => { const { x, y, right, bottom } = frame, wide = (x(1) - x(0)) * LOOK.bar, spots = bars.flatMap((one, index): [number, number][] => (one.line && one.line > 0 ? [[x(index), y(one.line / lineTop)]] : [])); return <>
      <Grid top={top} ticks={ticks} text={whole} frame={frame} />
      {bars.map((one, index) => one.value > 0 && <rect key={index} x={x(index) - wide / 2} y={y(one.value / top)} width={wide} height={bottom - y(one.value / top)} rx={LOOK.corner} fill={color} fill-opacity={spot === index ? 0.95 : 0.55} />)}
      {lineColor && <>{spots.length > 1 && <path class="stat-line" d={`M${spots[0]}${curve(spots)}`} stroke={lineColor} />}{spots.map(([left, height]) => <circle key={left} cx={left} cy={height} r={DOT.bar} fill={lineColor} />)}
        {far.map((tick) => <text key={tick} class="stat-axis" x={right + LOOK.gap} y={y(tick / top)} dy=".35em" style={{ fill: lineColor, opacity: 0.8 }}>{farText(tick)}</text>)}</>}
      <Along count={bars.length} name={(one) => bars[one].label} frame={frame} /></>; }}</Plot>
    {lineColor && data.barName && data.lineName && <H gap={16}>{key(color, data.barName, 0.6)}{key(lineColor, data.lineName)}</H>}</>}</StatsCard>;
}

const HEAT = { gap: 2, largest: 17, months: 18, corner: 2.5 }, GREENS = [white(0.05), hex(0x064e3b), hex(0x047857), hex(0x10b981), hex(0x34d399)], WEEK = 7;
/** A square for every day of the past year. */
export function HeatCard({ start, values, top }: { start: string; values: number[]; top: number }) {
  const { box, width } = useWidth(), [at, setSpot] = useState<number | null>(null), spot = at !== null && at < values.length ? at : null, weeks = Math.ceil(values.length / WEEK), step = Math.min(HEAT.largest, width / Math.max(weeks, 1)), steps = GREENS.length - 1;
  const color = (value: number) => (value > 0 ? GREENS[Math.min(steps, 1 + Math.floor(value / Math.max(top, 1) * steps))] : GREENS[0]), months = Array.from({ length: weeks }, (_, week) => days.label(days.shift(start, week * WEEK)).slice(0, 3));
  const follow = (event: MouseEvent) => {
    const area = box.current!.getBoundingClientRect(), row = Math.floor((event.clientY - area.top - HEAT.months) / step), next = Math.floor((event.clientX - area.left) / step) * WEEK + row;
    setSpot(row >= 0 && row < WEEK && next >= 0 && next < values.length ? next : null);
  };
  return <StatsCard title="Items shipped each day" note={spot === null ? null : `${days.label(days.shift(start, spot))}: ${Math.floor(values[spot])} item${values[spot] === 1 ? "" : "s"}`}>
    <div ref={box} class="stat-plot" style={{ height: HEAT.months + WEEK * HEAT.largest }} onMouseMove={follow} onMouseLeave={() => setSpot(null)}>{!!width && <svg width={width} height={HEAT.months + WEEK * HEAT.largest} role="img" aria-label="Items shipped each day">
      {months.map((name, week) => name !== months[week - 1] && week < weeks - 1 && <text key={week} class="stat-axis" style={{ fontSize: 10.5 }} x={week * step} y={6} dy=".35em">{name}</text>)}
      {values.map((value, index) => <rect key={index} x={Math.floor(index / WEEK) * step} y={HEAT.months + index % WEEK * step} width={step - HEAT.gap} height={step - HEAT.gap} rx={HEAT.corner} fill={color(value)} stroke={index === spot ? "#fff" : undefined} />)}</svg>}</div>
    <H gap={4} size={11.5} color={C.quiet}>Less{GREENS.map((one) => <i key={one} style={{ width: 12, height: 12, borderRadius: HEAT.corner, background: one }} />)}More</H></StatsCard>;
}

/** Flattened the way web maps flatten the globe. */
const flat = (latitude: number, longitude: number): [x: number, y: number] => [longitude, -Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360)) * 180 / Math.PI];
// The same frame and label spots as the website's map.
const CORNER = flat(49.4, -125), FAR = flat(24.4, -61.5), MAP = { width: FAR[0] - CORNER[0], height: FAR[1] - CORNER[1] };
const SPOTS: Record<string, [number, number]> = {
  AL: [32.78, -86.83], AZ: [34.05, -111.09], AR: [34.97, -92.37], CA: [36.78, -119.42], CO: [39.06, -105.36], CT: [41.6, -72.73], DE: [39.32, -75.51], DC: [38.91, -77.02],
  FL: [28.63, -82.45], GA: [32.65, -83.45], ID: [44.24, -114.48], IL: [40.05, -89.2], IN: [39.85, -86.28], IA: [42.07, -93.5], KS: [38.5, -98.38], KY: [37.65, -84.67],
  LA: [31.07, -91.96], ME: [45.37, -69.24], MD: [39.06, -76.8], MA: [42.23, -71.53], MI: [44.35, -85.41], MN: [46.28, -94.31], MS: [32.74, -89.68], MO: [38.46, -92.3],
  MT: [46.92, -110.45], NE: [41.13, -98.27], NV: [38.31, -117.05], NH: [43.45, -71.56], NJ: [40.3, -74.52], NM: [34.4, -106.11], NY: [42.93, -75.5], NC: [35.63, -79.81],
  ND: [47.53, -99.78], OH: [40.39, -82.76], OK: [35.57, -96.93], OR: [44.57, -120.51], PA: [40.59, -77.21], RI: [41.68, -71.51], SC: [33.86, -80.95], SD: [44.3, -99.44],
  TN: [35.75, -86.69], TX: [31.05, -97.56], UT: [39.32, -111.65], VT: [44.04, -72.71], VA: [37.77, -78.17], WA: [47.4, -121.49], WV: [38.49, -80.95], WI: [44.27, -89.62], WY: [42.76, -107.3],
};
/** Small eastern states get their label out at sea, with a line back. */
const OFFSHORE: Record<string, [number, number]> = { VT: [46, -65], NH: [44.7, -65], MA: [43.4, -65], RI: [42.1, -65], CT: [40.8, -65], NJ: [39.5, -65], DE: [38.2, -65], MD: [36.9, -65], DC: [35.6, -65] };
const onMap = (spot: [number, number]) => { const [x, y] = flat(...spot); return [x - CORNER[0], y - CORNER[1]]; };
const outlines = () => (STATES as number[][][]).map((rings) => rings.map((ring) => { let path = ""; for (let at = 0; at < ring.length; at += 2) path += `${at ? "L" : "M"}${onMap([ring[at + 1], ring[at]]).map((one) => one.toFixed(3))}`; return `${path}Z`; }).join(""));
const percent = (share: number) => `${share * 100}%`;
/** The states orders shipped to, with a count on each. */
export function MapCard({ places }: { places: Place[] }) {
  const [pointed, setPointed] = useState<string | null>(null), states = useMemo(outlines, []), away = places.filter((one) => !SPOTS[one.state]), on = places.find((one) => one.state === pointed);
  return <StatsCard title="Orders by state" note={on ? `${on.state}: ${on.detail}` : `${places.length} states`}>
    <div class="stat-map" style={{ aspectRatio: `${MAP.width} / ${MAP.height}` }}><svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} aria-hidden="true">{states.map((path, at) => <path key={at} d={path} />)}
      {places.map(({ state }) => { if (!OFFSHORE[state] || !SPOTS[state]) return null; const land = onMap(SPOTS[state]), sea = onMap(OFFSHORE[state]); return <line key={state} x1={land[0]} y1={land[1]} x2={sea[0]} y2={sea[1]} />; })}</svg>
      {places.map((one) => { const spot = OFFSHORE[one.state] ?? SPOTS[one.state]; if (!spot) return null; const [x, y] = onMap(spot);
        return <b key={one.state} aria-label={`${one.state}, ${one.detail}`} style={{ left: percent(x / MAP.width), top: percent(y / MAP.height) }} onMouseEnter={() => setPointed(one.state)} onMouseLeave={() => setPointed((now) => (now === one.state ? null : now))}>{one.count.toLocaleString("en-US")}</b>; })}</div>
    {!!away.length && <T size={12} color={C.quiet}>Not on the map: {away.map((one) => `${one.state} ${one.count}`).join(", ")}</T>}</StatsCard>;
}
