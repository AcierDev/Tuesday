import { COASTAL_COLORS, DESIGN_COLOR_NAMES } from "@/typings/constants";
import { ItemDesigns } from "@/typings/types";

export type PaintOrder = { item: { design?: string }; squares: number };

export const hasPaintDesigns = (orders: PaintOrder[]) => orders.some((order) => !!order.item.design?.trim());

/** The 4×6 paint label for one planner day, as a whole page ready to print. Used by the website and the Mac app. */
export function paintLabelHtml({ day, dateLabel, orders }: { day: string; dateLabel: string; orders: PaintOrder[] }): string | null {
  // Aggregate items in this column by design and compute squares-per-color.
  // For each design: sum total squares across all items of that design, then
  // divide by the number of colors in the design's palette — that's how many
  // squares of each color need to be painted. Multiple items of the same
  // design fold into a single line with their squares summed first.
  const designSummary = (() => {
    const byDesign = new Map<string, { items: number; squares: number }>();
    orders.forEach((meta) => {
      const design = meta.item.design?.trim();
      if (!design) return;
      const entry = byDesign.get(design) ?? { items: 0, squares: 0 };
      entry.items += 1;
      entry.squares += meta.squares;
      byDesign.set(design, entry);
    });
    return Array.from(byDesign.entries())
      .map(([design, { items, squares }]) => {
        const colors =
          DESIGN_COLOR_NAMES[design as ItemDesigns]?.length ?? 0;
        // +10% overage for paint waste/touch-ups, rounded up to the next
        // even number (paint stations work squares in pairs, and rounding to
        // even keeps batches balanced).
        const squaresPerColor =
          colors > 0 ? Math.ceil(((squares / colors) * 1.1) / 2) * 2 : 0;
        return { design, items, squares, colors, squaresPerColor };
      })
      .sort(
        (a, b) =>
          b.squaresPerColor - a.squaresPerColor ||
          a.design.localeCompare(b.design)
      );
  })();

  const formatSquares = (n: number) => n.toString();

  // Per-color square totals across designs that share the Coastal palette
  // (Coastal Dream, Oceanic Harmony, Tidal — same rule as
  // ItemUtil.getPaintRequirements). Each item splits its squares evenly
  // across its own palette, totals are summed per color number, then +10%
  // overage rounded up to the next even number — the same waste/pairing
  // rule as the per-design rows. Tidal's "L1/L2/L3" string colors are
  // tracked under their own keys elsewhere and skipped here.
  //
  // The grid only earns its space when 2+ of the three shared-palette
  // designs are present that day — with a single design the per-design
  // row already says everything the painter needs.
  const COASTAL_PALETTE_DESIGNS: ItemDesigns[] = [
    ItemDesigns.Coastal,
    ItemDesigns.Oceanic_Harmony,
    ItemDesigns.Tidal,
  ];
  const COASTAL_OVERAGE_FACTOR = 1.1;
  const COASTAL_ROUND_TO = 2;
  const COASTAL_GRID_MIN_DESIGNS = 2;
  const coastalColorTotals = (() => {
    const totals = new Map<number, number>();
    const matchedDesigns = new Set<ItemDesigns>();
    orders.forEach((meta) => {
      const design = meta.item.design as ItemDesigns | undefined;
      if (!design || !COASTAL_PALETTE_DESIGNS.includes(design)) return;
      const colors = DESIGN_COLOR_NAMES[design];
      if (!colors || colors.length === 0) return;
      const squaresPerColor = meta.squares / colors.length;
      colors.forEach((c) => {
        if (typeof c !== "number") return;
        totals.set(c, (totals.get(c) ?? 0) + squaresPerColor);
      });
      matchedDesigns.add(design);
    });
    if (matchedDesigns.size < COASTAL_GRID_MIN_DESIGNS) return null;
    const final = new Map<number, number>();
    totals.forEach((squares, num) => {
      final.set(
        num,
        Math.ceil((squares * COASTAL_OVERAGE_FACTOR) / COASTAL_ROUND_TO) *
          COASTAL_ROUND_TO
      );
    });
    return final;
  })();

    if (designSummary.length === 0) return null;

    const escape = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    const rows = designSummary
      .map(({ design, items, squares, colors, squaresPerColor }) => {
        // Only shrink rows when the grid is actually rendered — with one
        // shared-palette design the row carries the per-color count alone.
        const sharesGrid =
          coastalColorTotals !== null &&
          COASTAL_PALETTE_DESIGNS.includes(design as ItemDesigns);
        return `
          <li class="row${sharesGrid ? " row-shared" : ""}">
            <div class="row-text">
              <div class="design">${escape(design)}</div>
              <div class="math">${items}× · ${squares} sq ÷ ${colors} colors</div>
            </div>
            <div class="amount">${
              colors > 0 ? `${escape(formatSquares(squaresPerColor))}<span class="ea">ea</span>` : "—"
            }</div>
          </li>`;
      })
      .join("");

    // When the day is busy (4+ designs) the per-design rows fill the page,
    // so the shared-palette grid moves to its own second 4×6 sheet — same
    // day/date header, grid scaled up to fill the page.
    const SHARED_GRID_OVERFLOW_THRESHOLD = 4;
    const shouldOverflowGrid =
      coastalColorTotals !== null &&
      designSummary.length >= SHARED_GRID_OVERFLOW_THRESHOLD;

    const colorGridSection = (mode: "inline" | "page") => {
      if (!coastalColorTotals) return "";
      const boxes = Object.keys(COASTAL_COLORS)
        .map((numStr) => {
          const num = Number(numStr);
          const count = coastalColorTotals.get(num) ?? 0;
          return `
                <div class="color-box">
                  <div class="color-num">#${num}</div>
                  <div class="color-count">${count}</div>
                </div>`;
        })
        .join("");
      return `
        <div class="color-section${
          mode === "page" ? " color-section-page" : ""
        }">
          <div class="color-section-title">Coastal palette — squares per color</div>
          <div class="color-grid">${boxes}</div>
        </div>`;
    };

    return `<!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>Paint Label — ${escape(day)}</title>
          <style>
            @page { size: 4in 6in; margin: 0; }
            html, body {
              margin: 0; padding: 0;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
              color: #000; background: #fff;
            }
            .label {
              width: 4in; height: 6in;
              box-sizing: border-box;
              padding: 0.25in;
              display: flex; flex-direction: column;
              page-break-after: always;
              break-after: page;
            }
            .label:last-child {
              page-break-after: auto;
              break-after: auto;
            }
            .header {
              display: flex; align-items: baseline; justify-content: space-between;
              border-bottom: 2px solid #000;
              padding-bottom: 0.08in; margin-bottom: 0.12in;
            }
            .day { font-size: 28pt; font-weight: 800; line-height: 1; color: #000; }
            .date { font-size: 11pt; font-weight: 600; color: #000; }
            .subtitle {
              font-size: 14.3pt; font-weight: 700; letter-spacing: 0.08em;
              text-transform: uppercase; color: #000; margin-bottom: 0.08in;
            }
            .overage-note {
              display: block;
              font-size: 10.45pt; font-weight: 500; letter-spacing: 0.02em;
              text-transform: none; color: #000;
              margin-top: 0.02in;
            }
            ul.rows { list-style: none; padding: 0; margin: 0; }
            li.row {
              display: flex; align-items: center; gap: 0.1in;
              padding: 0.08in 0;
              border-bottom: 1px solid #ddd;
            }
            li.row:last-child { border-bottom: none; }
            .row-text { flex: 1; min-width: 0; }
            .design {
              font-size: 20.9pt; font-weight: 700; line-height: 1.1;
              overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .math { font-size: 12.65pt; color: #000; font-variant-numeric: tabular-nums; }
            .amount {
              font-size: 28.6pt; font-weight: 800; font-variant-numeric: tabular-nums;
              white-space: nowrap; color: #000;
            }
            .ea { font-size: 14.3pt; font-weight: 600; color: #000; margin-left: 2pt; }
            li.row-shared { padding: 0.04in 0; }
            li.row-shared .design { font-size: 13pt; font-weight: 700; }
            li.row-shared .math { font-size: 8.5pt; }
            li.row-shared .amount { font-size: 14pt; font-weight: 700; }
            li.row-shared .ea { font-size: 8pt; font-weight: 600; }
            .color-section {
              margin-top: 0.14in;
              padding-top: 0.1in;
              border-top: 1pt solid #000;
            }
            .color-section-title {
              font-size: 10.45pt; font-weight: 700; letter-spacing: 0.08em;
              text-transform: uppercase; color: #000;
              text-align: center;
              margin-bottom: 0.08in;
            }
            .color-grid {
              display: grid;
              grid-template-columns: repeat(5, 1fr);
              gap: 0.05in;
            }
            .color-box {
              height: 0.58in;
              border: 0.75pt solid #000;
              border-radius: 4pt;
              background: #fff;
              color: #000;
              display: flex; flex-direction: column;
              overflow: hidden;
            }
            .color-num {
              font-size: 8.5pt; font-weight: 700;
              letter-spacing: 0.04em;
              text-align: center;
              padding: 1.5pt 0;
              border-bottom: 0.5pt solid #000;
              background: #fff;
              line-height: 1;
            }
            .color-count {
              flex: 1;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 21pt; font-weight: 800;
              font-variant-numeric: tabular-nums;
              line-height: 1;
            }
            .color-section-page {
              margin-top: 0.18in;
              padding-top: 0;
              border-top: none;
            }
            .color-section-page .color-section-title {
              font-size: 12pt;
              margin-bottom: 0.12in;
            }
            @media print {
              html, body {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            }
          </style>
        </head>
        <body>
          <div class="label">
            <div class="header">
              <div class="day">${escape(day)}</div>
              <div class="date">${escape(dateLabel)}</div>
            </div>
            <div class="subtitle">
              Paint — squares per color
              <span class="overage-note">(includes +10% overage)</span>
            </div>
            <ul class="rows">${rows}</ul>
            ${shouldOverflowGrid ? "" : colorGridSection("inline")}
          </div>
          ${
            shouldOverflowGrid
              ? `
          <div class="label">
            <div class="header">
              <div class="day">${escape(day)}</div>
              <div class="date">${escape(dateLabel)}</div>
            </div>
            ${colorGridSection("page")}
          </div>`
              : ""
          }
        </body>
      </html>
`;
}
