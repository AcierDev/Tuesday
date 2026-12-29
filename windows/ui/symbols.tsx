// The Mac app's icon names, drawn with an open icon set. Apple's own icons may only be used on Apple devices.
import type { FunctionComponent } from "preact";
import { useState } from "preact/hooks";
import { Activity, Archive, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpRight, Barcode, Bell, BellDot, Box, Brush, Calculator, Calendar, CalendarClock, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Circle, File, Image, Square, CircleAlert, CircleArrowUp, CircleCheck, CircleDollarSign, CircleHelp, CirclePause, CircleX, ClipboardList, Clock, CloudOff, Cog, Columns3, Copy, CornerUpRight, Download, Ellipsis, FileImage, FileText, Flag, Folder, Grid2x2, Grid3x2,
  Hammer, Hash, History, Inbox, Info, Layers, Link, ListTodo, ListFilter, ListPlus, Lock, Mail, MailOpen, MailWarning, MapPin, Maximize2, MessageCircle, MessagesSquare, Minimize2, Minus, Monitor, Moon, MoveVertical, Package, Paintbrush, Palette, Paperclip, Pause,
  PencilLine, PencilRuler, Pin, Play, Plus, Printer, Redo2, RotateCcw, RotateCw, Search, Send, Settings, Share, ShoppingBag, Smartphone, Sparkles, SquareArrowOutUpRight, SquareCheck, SquarePen, SquareStack, StickyNote, Store, Sun, Sunset, Tag, Trash2, TreePine,
  TriangleAlert, Truck, Undo2, UserPlus, UserRound, Users, WandSparkles, WifiOff, X, Zap, Ruler, Scissors, Shield, Wrench, type LucideProps } from "lucide-preact";

const SYMBOLS: Record<string, FunctionComponent<LucideProps>> = {
  "sun.max": Sun, checklist: ListTodo, square: Square, photo: Image, doc: File, paintpalette: Palette, shippingbox: Package, "clock.arrow.circlepath": History, gearshape: Settings, "gearshape.circle": Cog, "arrow.clockwise": RotateCw, "arrow.counterclockwise": RotateCcw, "truck.box": Truck,
  pin: Pin, "line.3.horizontal.decrease.circle": ListFilter, magnifyingglass: Search, "xmark.circle": CircleX, xmark: X, checkmark: Check, "checkmark.circle": CircleCheck, "checkmark.square": SquareCheck, "envelope.open": MailOpen, envelope: Mail, "envelope.badge": MailWarning, "exclamationmark.circle": CircleAlert,
  "exclamationmark.triangle": TriangleAlert, "pause.circle": CirclePause, pause: Pause, play: Play, "paperplane.circle": Send, paperplane: Send, tray: Inbox, "tray.full": Inbox, "tray.and.arrow.down": Download, "square.and.arrow.down": Download, "square.and.arrow.up": Share, "tree": TreePine, plus: Plus, minus: Minus,
  "chevron.down": ChevronDown, "chevron.right": ChevronRight, "chevron.left": ChevronLeft, "chevron.backward": ChevronLeft, "chevron.up": ChevronUp, "arrow.up.right": ArrowUpRight, "arrow.up.right.square": SquareArrowOutUpRight, "arrow.up.forward.app": SquareArrowOutUpRight, "arrow.right": ArrowRight, "arrow.left": ArrowLeft, "arrow.up": ArrowUp,
  "arrow.down.left": ArrowDownLeft, "arrow.left.arrow.right": ArrowLeftRight, "arrow.up.and.down": MoveVertical, "arrow.turn.up.right": CornerUpRight, "arrow.uturn.backward": Undo2, "arrow.uturn.forward": Redo2, "arrow.up.circle": CircleArrowUp, "arrow.up.left.and.arrow.down.right": Maximize2, "arrow.down.right.and.arrow.up.left": Minimize2,
  paperclip: Paperclip, printer: Printer, ellipsis: Ellipsis, "doc.on.doc": Copy, sparkles: Sparkles, "wand.and.stars": WandSparkles, "bubble.left": MessageCircle, "bubble.left.and.bubble.right": MessagesSquare, trash: Trash2, tag: Tag, storefront: Store, "square.and.pencil": SquarePen, "pencil.line": PencilLine, "pencil.and.ruler": PencilRuler,
  "questionmark.circle": CircleHelp, person: UserRound, "person.2": Users, "person.badge.plus": UserPlus, "note.text": StickyNote, lock: Lock, iphone: Smartphone, hammer: Hammer, clock: Clock, circle: Circle, bell: Bell, "bell.badge": BellDot, barcode: Barcode, "wifi.slash": WifiOff, "icloud.slash": CloudOff, "waveform.path.ecg": Activity,
  "text.badge.plus": ListPlus, "square.stack": SquareStack, "square.stack.3d.up": Layers, "square.grid.3x2": Grid3x2, "square.grid.2x2": Grid2x2, "rectangle.split.3x1": Columns3, "plus.forwardslash.minus": Calculator, "paintbrush.pointed": Brush, paintbrush: Paintbrush, "list.bullet.clipboard": ClipboardList, link: Link, "info.circle": Info, folder: Folder,
  flag: Flag, "dollarsign.circle": CircleDollarSign, "doc.text": FileText, "doc.richtext": FileImage, desktopcomputer: Monitor, "chart.bar": ChartColumn, "calendar.badge.clock": CalendarClock, calendar: Calendar, bolt: Zap, bag: ShoppingBag, mappin: MapPin, number: Hash, cube: Box, archivebox: Archive, sunset: Sunset, moon: Moon,
  shield: Shield, scissors: Scissors, ruler: Ruler, screwdriver: Wrench,
};
/** Solid shapes with their inner lines cut out, as Apple draws them. */
const ROUND = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z";
const CUT: Record<string, [shape: string, lines: string, dots?: string]> = {
  "checkmark.circle": [ROUND, "m7.8 12.3 2.9 2.9 5.6-6"], "exclamationmark.circle": [ROUND, "M12 7v6M12 16.7v.01"], clock: [ROUND, "M12 6.5V12l3.6 2.1"], "arrow.up.circle": [ROUND, "M12 17V7.5M7.8 11.5 12 7.3l4.2 4.2"], "pause.circle": [ROUND, "M9.7 8.5v7M14.3 8.5v7"], "xmark.circle": [ROUND, "m8.7 8.7 6.6 6.6m0-6.6-6.6 6.6"],
  "checkmark.square": ["M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z", "m7.8 12.3 2.9 2.9 5.6-6"], "exclamationmark.triangle": ["M12 3.5 21.5 20h-19z", "M12 9.5v4.7M12 17.3v.01"],
  paintpalette: ["M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.83-.44-1.12-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z", "M6.6 12.4v.01M8.6 7.6v.01M13.4 6.4v.01M17.4 10.2v.01"],
  shippingbox: ["M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z", "M3 7l9 5.1L21 7M12 12v11M7.5 4.2l9 5.2"], "truck.box": ["M3 5h10v11.5H2V6a1 1 0 0 1 1-1zM15.5 8.5H19l3 4v4h-6.5z", "M6.5 17.5v.01M18 17.5v.01", "M6.5 17.5v.01M18 17.5v.01"],
  envelope: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "m2 7.5 10 6.3 10-6.3"], "tray.full": ["M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z", "M2 12.5h6l2 3h4l2-3h6M8 8.3h8"], "square.grid.2x2": ["M3 3h7.5v7.5H3zM13.5 3H21v7.5h-7.5zM3 13.5h7.5V21H3zM13.5 13.5H21V21h-7.5z", ""],
  storefront: ["M4.5 3h15L22 8.5a3 3 0 0 1-2 2.8V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8.7a3 3 0 0 1-2-2.8z", "M8.7 3.5 8 9.5M15.3 3.5l.7 6M4 12.6h16M9.5 21v-4.5h5V21"], bag: ["M6 7h12l2 13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20zM8 7a4 4 0 0 1 8 0h-1.6a2.4 2.4 0 0 0-4.8 0z", "M4 7.9h16"],
  "list.bullet.clipboard": ["M6 4h3a3 3 0 0 1 6 0h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M8 11.5v.01M11.5 11.5H16M8 16.5v.01M11.5 16.5H16M9.5 6.2h5"], "bubble.left.and.bubble.right": ["M4 3h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7l-5 4V5a2 2 0 0 1 2-2zM17.5 8.5H20a2 2 0 0 1 2 2V21l-4.5-3.5H11a2 2 0 0 1-2-2v-1h5.5a3 3 0 0 0 3-3z", ""],
};
/** Icons Lucide has no match for, drawn as lines. */
const LINES: Record<string, string> = {
  "plus.forwardslash.minus": "M5.5 4v6M2.5 7h6M18.5 3.5l-13 17M15 18h6.5", "pencil.and.ruler": "M3.6 6.5h3.2v12l-1.6 3-1.6-3zM3.6 3.4h3.2M12 2.5h8a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1zM21 6.5h-3.5M21 10.2h-5M21 13.9h-3.5M21 17.6h-5",
  "gearshape.circle": `${ROUND}M12 7.2a4.8 4.8 0 1 0 .01 0zM12 5.9v1.3M12 16.8v1.3M5.9 12h1.3M16.8 12h1.3M7.7 7.7l.9.9M15.4 15.4l.9.9M7.7 16.3l.9-.9M15.4 8.6l.9-.9M12 10.6a1.4 1.4 0 1 0 .01 0z`,
  barcode: "M2.5 5v14M5.5 5v14M8 5v14M8.9 5v14M12 5v14M14.6 5v14M15.5 5v14M18.5 5v14M21.5 5v14",
  checklist: "M6 3.5a2.7 2.7 0 1 0 .01 0zM6 15a2.7 2.7 0 1 0 .01 0zM13 6.2h8.5M13 17.7h8.5M4.8 6.3l.9.9 1.7-1.9", "line.3.horizontal.decrease.circle": `${ROUND}M7 9.3h10M8.5 12.5h7M10.3 15.7h3.4`,
  "square.stack": "M6 8.5h12a2 2 0 0 1 2 2V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9.5a2 2 0 0 1 2-2zM5.5 5.2h13M7.5 2h9", "note.text": "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 8.3h18M7 12.3h10M7 16h7", "bubble.left": "M5 4h14a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 19 17h-8l-4.5 4v-4H5a2.5 2.5 0 0 1-2.5-2.5v-8A2.5 2.5 0 0 1 5 4z",
};
let cuts = 0;
/** Drawn solid, as Apple draws its ".fill" icons. The rest of the solid ones keep their inner lines, so they stay readable. */
const SOLID = new Set(["pin", "circle", "bolt", "play", "pause", "bell", "tag", "sun.max", "paperplane"]);
/** An icon by the Mac app's own name for it. Size is the Mac's font size. */
export function Symbol({ name, size = 14, weight = 2, color, class: className, style }: { name: string; size?: number; weight?: number; color?: string; class?: string; style?: Record<string, string | number> }) {
  const plain = name.replace(".fill", ""), cut = name.includes(".fill") ? CUT[plain] : undefined, [id] = useState(() => `cut${cuts++}`), Drawn = SYMBOLS[name] ?? SYMBOLS[plain], GROW = 1.16;
  if (!Drawn) { console.warn(`No icon for ${name}`); return null; }
  const side = Math.round(size * GROW * 2) / 2;
  if (cut) return <svg {...{ color: color ?? "currentColor", "aria-hidden": true }} class={`sym ${className ?? ""}`} width={side} height={side} viewBox="0 0 24 24" style={style}><mask id={id}><path d={cut[0]} fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round" /><path d={cut[1]} fill="none" stroke="#000" stroke-width={cut[2] ? 7.5 : plain === "paintpalette" ? 3 : 2} stroke-linecap="round" stroke-linejoin="round" />{cut[2] && <path d={cut[2]} stroke="#fff" stroke-width="4.6" stroke-linecap="round" />}</mask><rect width="24" height="24" fill="currentColor" mask={`url(#${id})`} /></svg>;
  if (LINES[name]) return <svg {...{ color: color ?? "currentColor", "aria-hidden": true }} class={`sym ${className ?? ""}`} width={side} height={side} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={size > 22 ? 1.4 : Math.min(weight, 2)} stroke-linecap="round" stroke-linejoin="round" style={style}><path d={LINES[name]} /></svg>;
  return <Drawn class={`sym ${className ?? ""}`} size={side} strokeWidth={weight} color={color ?? "currentColor"} fill={name.includes(".fill") && SOLID.has(plain) ? color ?? "currentColor" : "none"} aria-hidden="true" style={style} />;
}
