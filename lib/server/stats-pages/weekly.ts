import type { Metric } from "@/lib/reporting/marketing";
import type { WeeklyReport } from "@/lib/reporting/weekly-report";

import type { Block, Cell, StatsPage } from "./blocks";

// The website's Weekly Report page as ready-made parts. The route checks the
// reporting token before this is built.

const CURRENCY_DECIMALS = 2;
const MISSING = "Not available";
const TIME_ZONE = "America/Los_Angeles";
const PLATFORMS = ["facebook", "instagram", "pinterest"] as const;

const number = (value: number | null | undefined, money = false) =>
  value == null ? MISSING : new Intl.NumberFormat("en-US", { ...(money ? { style: "currency", currency: "USD" } : {}), maximumFractionDigits: CURRENCY_DECIMALS }).format(value);
const metric = (value: Metric, money = false) =>
  `${number(value.value, money)}${value.complete ? "" : ` · ${value.coveredDays} days captured; incomplete`}`;
const cell = (text: string): Cell => ({ text });

export function weeklyPage(report: WeeklyReport): StatsPage {
  const { current: c, prior: p } = report;
  const f = c.fulfillment, m = c.marketing, before = p.marketing;
  const { etsy, shopify } = m.shops;
  type Rate = { favorites: Metric; listingViews: Metric; favoritesPer100Views: number | null };
  const rate = (row?: Rate) => cell(row ? `${metric(row.favorites)} / ${metric(row.listingViews)} (${number(row.favoritesPer100Views)} per 100)` : MISSING);
  const ads = [
    ["Etsy Ads", m.ads.etsyAds, before.ads.etsyAds],
    ["Etsy Offsite fees", m.ads.etsyOffsite, before.ads.etsyOffsite],
    ["Meta Facebook", m.ads.meta.facebook, before.ads.meta.facebook],
    ["Meta Instagram", m.ads.meta.instagram, before.ads.meta.instagram],
    ["Meta other", m.ads.meta.other, before.ads.meta.other],
    ["Pinterest", m.ads.pinterest, before.ads.pinterest],
    ["Other paid", m.ads.other, before.ads.other],
  ] as const;
  const missing = [...m.paidSpend.incompleteChannels, ...(m.paidSpend.offsiteFeesComplete ? [] : ["etsy_offsite"])];
  const inquiries = m.inquiries;
  const costs = m.economics.etsy;
  const blocks: Block[] = [
    { kind: "tiles", tiles: [
      { label: "Completed items", value: number(f.completedItems), sub: `prior ${p.fulfillment.completedItems}` },
      { label: "Carrier scans", value: number(f.carrierAcceptedItems), sub: `prior ${p.fulfillment.carrierAcceptedItems}` },
      { label: "On time / dated completions", value: `${f.onTimeCompleted} / ${f.onTimeCompleted + f.lateCompleted}`, sub: `${f.unknownDueAtCompletion} unknown promise dates` },
      { label: "Overdue now / backlog", value: `${f.overdueNow} / ${Object.values(f.backlogByStatus).reduce((a, b) => a + b, 0)}`, sub: `${number(f.backlogSquares)} squares; ${f.backlogUnknownSize} unknown sizes` },
    ] },
    { kind: "text", title: `Fulfillment · ${c.window.start}–${c.window.end}`, lines: [
      `Lead time: median ${number(f.leadTimeDays.median)} days, P90 ${number(f.leadTimeDays.p90)} days across ${f.leadTimeDays.count} completed items.`,
      `Original promise: ${f.onTimeOriginalPromise} on time, ${f.lateOriginalPromise} late, ${f.unknownOriginalPromise} unknown; ${f.promiseExtensions} promises extended before completion.`,
      `Completed by linked sales channel: Etsy ${f.completedBySalesChannel.etsy}, Shopify ${f.completedBySalesChannel.shopify}, other ${f.completedBySalesChannel.other}, unknown ${f.completedBySalesChannel.unknown}.`,
      `Dashboard snapshots: backlog ${number(c.datedSnapshots.backlog?.squares)} squares vs ${number(p.datedSnapshots.backlog?.squares)} prior; health score ${number(c.datedSnapshots.health?.score)} vs ${number(p.datedSnapshots.health?.score)}. Snapshot times may precede midnight.`,
      `Current backlog is as of ${new Date(f.asOf).toLocaleString("en-US", { timeZone: TIME_ZONE })}; it is not a historical week-end snapshot.`,
    ] },
    { kind: "table", title: "Shop performance", columns: [{ title: "Source" }, { title: "Favorites / listing views · current" }, { title: "Prior" }], empty: "", rows: [
      [cell("Etsy shop"), rate(etsy), rate(before.shops.etsy)],
      ...Object.entries(m.etsyListings).map(([id, row]) => [cell(`Etsy listing ${id}`), rate(row), rate(before.etsyListings[id])]),
    ] },
    { kind: "text", lines: [
      `Etsy: ${metric(etsy.visits)} visits, ${metric(etsy.orders)} orders, ${metric(etsy.revenue, true)} revenue. Prior: ${metric(before.shops.etsy.orders)} orders, ${metric(before.shops.etsy.revenue, true)}.`,
      `Etsy traffic, where verified: organic ${metric(etsy.organicVisits)}, paid ${metric(etsy.paidVisits)}, social ${metric(etsy.socialVisits)}. Source buckets can overlap and are not sales attribution.`,
      `Shopify: ${metric(shopify.visits)} sessions, ${metric(shopify.orders)} orders, ${metric(shopify.revenue, true)} sales. Kept separate from Etsy.`,
    ] },
    { kind: "table", title: "Social profiles · separate from paid ads", columns: ["Profile", "Reach", "Engagements", "Saves", "Shop-link clicks"].map((title) => ({ title })), empty: "", rows: PLATFORMS.map((platform) => {
      const row = m.social[platform];
      return [cell(platform[0]!.toUpperCase() + platform.slice(1)), cell(metric(row.reach)), cell(metric(row.engagements)), cell(metric(row.saves)), cell(metric(row.shopLinkClicks))];
    }) },
    { kind: "text", title: "Buyer intent", lines: [
      `Rolling Etsy carts captured Wednesday: 7 days ${number(m.cartSnapshots.last7Days?.count)}; 30 days ${number(m.cartSnapshots.last30Days?.count)}. Prior Wednesday: ${number(before.cartSnapshots.last7Days?.count)} / ${number(before.cartSnapshots.last30Days?.count)}. These are snapshots, not exact weekly cart additions.`,
      `Distinct new presale conversations: ${inquiries?.count == null && inquiries?.minimumVerified != null ? `At least ${inquiries.minimumVerified}; exact total unavailable` : number(inquiries?.count)}.`,
    ] },
    { kind: "text", title: "Paid channels", lines: [
      `Verified upfront spend: ${number(m.paidSpend.verifiedUpfrontSubtotal, true)} (${number(m.paidSpend.averageUpfrontPerDay, true)}/day), prior ${number(before.paidSpend.verifiedUpfrontSubtotal, true)}. Offsite fees: ${number(m.paidSpend.verifiedOffsiteFees, true)}. Verified charge subtotal: ${number(m.paidSpend.verifiedChargesSubtotal, true)}. Observed active caps: ${number(m.paidSpend.activeDailyBudgetCapsObserved, true)}/day.`,
      ...(missing.length ? [`Charge subtotal is incomplete: ${missing.join(", ")}. An absent channel is not $0.`] : []),
      "Budget caps are recorded separately from spend. Offsite fees and attributed revenue are not added to shop sales.",
      ...m.ads.campaignDelivery.map((row) => `${row.platform} ${row.campaignId ?? row.placement ?? "all"}: ${row.status}, cap ${number(row.dailyBudgetCap, true)}/day as of ${row.observedDate}; weekly spend ${metric(row.spend, true)}${row.status === "active" && row.spend.complete && row.spend.value === 0 ? " · active with no delivery" : ""}`),
    ] },
    ...ads.map(([title, now, then]): Block => ({ kind: "table", title, count: now.sourceTimezones.join(", ") || "Source time zone not available", empty: "",
      columns: ["Spend current / prior", "Impressions", "Clicks", "Landing-page views", "CTR / CPC / CPM", "Attributed orders / revenue", "CPA / ROAS"].map((column) => ({ title: column })),
      rows: [[
        cell(`${metric(now.spend, true)} / ${metric(then.spend, true)}`), cell(metric(now.impressions)), cell(metric(now.clicks)), cell(metric(now.landingPageViews)),
        cell(`${now.ctrPercent == null ? MISSING : `${number(now.ctrPercent)}%`} / ${number(now.cpc, true)} / ${number(now.cpm, true)}`),
        cell(`${metric(now.attributedOrders)} / ${metric(now.attributedRevenue, true)}`), cell(`${number(now.cpa, true)} / ${number(now.roas)}`),
      ]] })),
    { kind: "text", title: "Order costs and verified changes", lines: [
      `Etsy cost records: ${costs.orderRecords}; Shopify: ${m.economics.shopify.orderRecords}. Etsy material cost ${metric(costs.materialsCost, true)}, labor ${metric(costs.laborCost, true)}, shipping ${metric(costs.shippingCost, true)}.`,
      `Known Etsy contribution: ${number(costs.contribution.value, true)} across ${costs.contribution.completeOrders} fully costed order records. This is separate from shop sales and ad attribution.`,
      ...(m.changes.length ? m.changes.map((change) => `${change.effectiveAt.slice(0, 10)} · ${change.area}: ${change.summary}`) : ["No changes recorded for this period."]),
    ] },
  ];
  return {
    eyebrow: "Weekly Report",
    headline: `${c.window.start} to ${c.window.end}`,
    notes: ["Pacific full-day periods. Order-item completions and carrier scans are separate."],
    blocks,
  };
}
