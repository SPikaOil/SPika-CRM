/**
 * Order flow — what a customer buys, how much of it, and whether that is
 * growing or shrinking.
 *
 * The rhythm (how OFTEN they order) already lives in `order-rhythm.ts` and this
 * does not repeat it: it takes that answer and adds the rest of the picture.
 * One shared file again, so the tab on a customer and the list across all
 * customers can never disagree.
 *
 * Everything here is derived from the orders that are already in the database.
 * No new table, no new column, nothing to migrate.
 *
 * Honesty, same as the rhythm: with 28 customers who have ordered at all, only
 * 11 have the four order moments a real cadence needs. A screen built on this
 * has to be able to say "too little history" rather than draw a confident line
 * through two dots.
 */
import { computeOrderRhythm, effectiveOrderDate, type OrderRhythm, type RhythmOrder } from './order-rhythm'

/** An order as this file needs it. Supersets `RhythmOrder`. */
export interface FlowOrder extends RhythmOrder {
  id?: string
  total?: number | string | null
  /** XCG per unit of `currency`. The dashboard converts the same way. */
  fx_rate?: number | string | null
  currency?: string | null
  order_type?: string | null
  items?: {
    sku?: string | null
    name?: string | null
    qty?: number | null
    unit_price?: number | string | null
    line_total?: number | string | null
  }[] | null
}

/** One buying moment: a calendar day on which this customer ordered. */
export interface FlowMoment {
  date: string
  /** In XCG — every order is converted with its own rate, like the dashboard. */
  amount: number
  /** How many orders were placed that day. Usually one. */
  orders: number
  /** Bottles sold that day. See `soldBottles` for what counts as one. */
  bottles: number
  /**
   * Days since the previous buying moment. Null on the first one, which has
   * nothing before it.
   *
   * It lives on the moment itself so the three charts on the customer tab can
   * share one row of bars: bar seven is the same order in all three, and the
   * gap sits under the order it came before.
   */
  gapBefore: number | null
}

export type ProductTrend = 'up' | 'down' | 'flat' | 'stopped' | 'new'

/**
 * One product, across this customer's whole history.
 *
 * Sold lines only, by the same rule as `soldBottles`. Her ruling of
 * 2026-11-08: "gratis samples is GEEN verkoop". So a sample does not appear
 * here, and the units in this list add up to `lifetimeBottles` exactly — the
 * two cannot drift apart any more.
 */
export interface ProductFlow {
  sku: string
  name: string
  /** Units over every moment. */
  units: number
  /** Units per moment, in the same order as `moments`. */
  perMoment: number[]
  firstDate: string
  lastDate: string
  trend: ProductTrend
}

export type FlowTrend = 'up' | 'down' | 'flat'

export interface OrderFlow {
  rhythm: OrderRhythm
  moments: FlowMoment[]
  /** Last order plus the usual gap. Null when there is no usual gap yet. */
  nextExpected: string | null
  /** Days until `nextExpected`; negative when it has passed. */
  daysUntilExpected: number | null
  /** Average value of a buying moment, in XCG. */
  averageAmount: number | null
  lastAmount: number | null
  /** Last moment against the average, as a percentage. +12 means 12% above. */
  lastVsAverage: number | null
  /** The three most recent moments against the three before them. */
  trend: FlowTrend | null
  trendPct: number | null
  /** Average bottles per buying moment. Null when they have never ordered. */
  averageBottles: number | null
  /**
   * Average days between two orders, over EVERY gap this customer has.
   *
   * Her request of 2026-12-02: "wat wel bij info erbij moet Ave days between
   * orders". Deliberately not the same figure as `rhythm.medianInterval`, which
   * is a median over the last six gaps and is what predicts the next order and
   * what the dashboard calls a customer quiet on. Two different questions: this
   * one says what this customer is like, that one says what to expect next.
   */
  averageInterval: number | null
  /**
   * The longest gap they have ever left. It is what tells you whether 38 days
   * is alarming for THIS customer or an ordinary Tuesday.
   */
  longestInterval: number | null
  /** Everything they have ever ordered, biggest first. */
  products: ProductFlow[]
  /** Total value of everything, in XCG. */
  lifetimeValue: number
  /** Total bottles sold to them, ever. */
  lifetimeBottles: number
}

// Same exclusions as the rhythm: a deleted order never happened, and one
// waiting for approval has not happened yet.
const EXCLUDED = new Set(['deleted', 'pending_approval'])

const dayKey = (d: string) => new Date(d).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000)

/** An order's value in XCG, whatever it was invoiced in. */
export function orderValueXcg(o: FlowOrder): number {
  return Number(o.total ?? 0) * (Number(o.fx_rate) || 1)
}

/**
 * Bottles SOLD on an order. Her answer of 2026-11-08, asked straight out:
 * "alleen verkochte flessen" — samples and returns do not count.
 *
 * Two things are therefore skipped:
 *
 *   · a return sku. `oil-30ml-table-return` is empty glass coming back, not a
 *     bottle going out.
 *   · a line nobody paid for. The free sample skus sit at 0.00, and a normal
 *     bottle discounted to nothing is a giveaway too — not a sale. So the test
 *     is the money on the line, not the name of the product, and a sample sku
 *     that is one day sold for real would count by itself.
 *
 * `line_total` is what the order itself says the line came to, discount
 * included. Older orders that predate that field fall back to price × qty.
 *
 * POS material cannot land here: it lives in its own field on the transport,
 * never between the order lines.
 */
export function soldBottles(o: FlowOrder): number {
  let n = 0
  for (const line of o.items ?? []) {
    const sku = (line.sku ?? '').trim().toLowerCase()
    if (!sku || sku.includes('return')) continue
    const qty = Number(line.qty ?? 0)
    if (!(qty > 0)) continue
    const charged =
      line.line_total != null ? Number(line.line_total) : Number(line.unit_price ?? 0) * qty
    if (!(charged > 0)) continue
    n += qty
  }
  return n
}

function addDays(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Up or down, over the three most recent moments against the three before.
 *
 * Three and not two because one big order should not flip a customer to
 * "shrinking", and not more than three because the point is what they are doing
 * NOW. Under four moments there is nothing to compare and it returns null —
 * saying nothing beats saying something made up.
 */
function compare(values: number[]): { trend: FlowTrend | null; pct: number | null } {
  if (values.length < 4) return { trend: null, pct: null }
  const recent = values.slice(-3)
  const before = values.slice(-6, -3)
  if (before.length === 0) return { trend: null, pct: null }
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
  const a = avg(before)
  const b = avg(recent)
  if (a === 0) return { trend: b > 0 ? 'up' : 'flat', pct: null }
  const pct = +(((b - a) / a) * 100).toFixed(0)
  // Inside ten percent is noise, not a direction.
  return { trend: pct > 10 ? 'up' : pct < -10 ? 'down' : 'flat', pct }
}

export function computeOrderFlow(orders: FlowOrder[] | undefined | null): OrderFlow {
  const rhythm = computeOrderRhythm(orders as RhythmOrder[])

  const live = (orders ?? []).filter(o => !(o.status && EXCLUDED.has(o.status)))

  // Group by buying day, exactly as the rhythm counts them.
  const byDay = new Map<string, { amount: number; orders: number; bottles: number }>()
  for (const o of live) {
    const raw = effectiveOrderDate(o)
    if (!raw) continue
    const day = dayKey(raw)
    const cur = byDay.get(day) ?? { amount: 0, orders: 0, bottles: 0 }
    cur.amount += orderValueXcg(o)
    cur.orders += 1
    cur.bottles += soldBottles(o)
    byDay.set(day, cur)
  }
  const moments: FlowMoment[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v], i, all) => ({
      date,
      amount: +v.amount.toFixed(2),
      orders: v.orders,
      bottles: v.bottles,
      gapBefore: i === 0 ? null : daysBetween(all[i - 1][0], date),
    }))

  // Every gap, not the last six: the average and the longest are facts about
  // the whole history, and cutting them off at six would make a customer who
  // once disappeared for three months look steady.
  const gaps = moments.map(m => m.gapBefore).filter((n): n is number => n != null)
  const averageInterval = gaps.length
    ? Math.round(gaps.reduce((s, v) => s + v, 0) / gaps.length)
    : null
  const longestInterval = gaps.length ? Math.max(...gaps) : null

  const amounts = moments.map(m => m.amount)
  const lifetimeValue = +amounts.reduce((s, v) => s + v, 0).toFixed(2)
  const averageAmount = amounts.length ? +(lifetimeValue / amounts.length).toFixed(2) : null
  const lifetimeBottles = moments.reduce((s, m) => s + m.bottles, 0)
  const averageBottles = moments.length ? Math.round(lifetimeBottles / moments.length) : null
  const lastAmount = amounts.length ? amounts[amounts.length - 1] : null
  const lastVsAverage =
    averageAmount && averageAmount > 0 && lastAmount != null
      ? +(((lastAmount - averageAmount) / averageAmount) * 100).toFixed(0)
      : null

  const { trend, pct: trendPct } = compare(amounts)

  // Next expected: the last order plus the gap they usually leave.
  const today = new Date().toISOString().slice(0, 10)
  const nextExpected =
    rhythm.lastOrderDate && rhythm.medianInterval != null
      ? addDays(rhythm.lastOrderDate, Math.round(rhythm.medianInterval))
      : null
  const daysUntilExpected = nextExpected ? daysBetween(today, nextExpected) : null

  // ── What they buy ──
  const dayIndex = new Map(moments.map((m, i) => [m.date, i]))
  const perSku = new Map<string, { name: string; perMoment: number[]; first: string; last: string }>()
  for (const o of live) {
    const raw = effectiveOrderDate(o)
    if (!raw) continue
    const idx = dayIndex.get(dayKey(raw))
    if (idx == null) continue
    for (const line of o.items ?? []) {
      const sku = (line.sku ?? '').trim()
      if (!sku) continue
      const qty = Number(line.qty ?? 0)
      if (!qty) continue
      // Same test as soldBottles: a free sample is not a purchase and empty
      // glass coming back is not one either. Her ruling of 2026-11-08.
      if (sku.toLowerCase().includes('return')) continue
      const charged =
        line.line_total != null ? Number(line.line_total) : Number(line.unit_price ?? 0) * qty
      if (!(charged > 0)) continue
      const row = perSku.get(sku) ?? {
        name: line.name ?? sku,
        perMoment: new Array(moments.length).fill(0),
        first: moments[idx].date,
        last: moments[idx].date,
      }
      row.perMoment[idx] += qty
      if (moments[idx].date < row.first) row.first = moments[idx].date
      if (moments[idx].date > row.last) row.last = moments[idx].date
      perSku.set(sku, row)
    }
  }

  const products: ProductFlow[] = [...perSku.entries()]
    .map(([sku, row]) => {
      const units = row.perMoment.reduce((s, v) => s + v, 0)
      const recent = row.perMoment.slice(-3).reduce((s, v) => s + v, 0)
      const before = row.perMoment.slice(-6, -3).reduce((s, v) => s + v, 0)
      let t: ProductTrend
      if (moments.length < 4) t = 'flat'
      else if (recent === 0 && before > 0) t = 'stopped'
      else if (before === 0 && recent > 0) t = 'new'
      else if (before === 0) t = 'flat'
      else {
        const change = ((recent - before) / before) * 100
        t = change > 10 ? 'up' : change < -10 ? 'down' : 'flat'
      }
      return { sku, name: row.name, units, perMoment: row.perMoment, firstDate: row.first, lastDate: row.last, trend: t }
    })
    .sort((a, b) => b.units - a.units)

  return {
    rhythm,
    moments,
    nextExpected,
    daysUntilExpected,
    averageAmount,
    lastAmount,
    lastVsAverage,
    trend,
    trendPct,
    averageBottles,
    averageInterval,
    longestInterval,
    products,
    lifetimeValue,
    lifetimeBottles,
  }
}

/** One calendar month, totalled over everybody. */
export interface MonthTotal {
  /** 'YYYY-MM'. */
  month: string
  /** Value in XCG. */
  amount: number
  /** Bottles sold, by the same rule as everywhere else. */
  bottles: number
  /** How many buying moments landed in that month. */
  moments: number
}

/**
 * What was ordered per month, over every customer on the screen.
 *
 * Her request of 2026-11-08: "ik wil ook per maand kunnen zien wat er totaal
 * besteld is aan waarde en flessen".
 *
 * Built from the buying moments the screen already has, not from a second
 * query, so the month block and the rows below it can never show a different
 * total for the same orders.
 *
 * Months with nothing in them are filled in as zero rather than skipped: a gap
 * in the row of bars is the whole point — it shows a month in which nothing
 * went out, which a list of only the good months hides.
 *
 * @param months How many months back, counting the current one. 0 or less
 *   means every month there has ever been.
 */
export function monthlyTotals(flows: { moments: FlowMoment[] }[], months = 12): MonthTotal[] {
  const by = new Map<string, MonthTotal>()
  for (const f of flows) {
    for (const m of f.moments) {
      const key = m.date.slice(0, 7)
      const cur = by.get(key) ?? { month: key, amount: 0, bottles: 0, moments: 0 }
      cur.amount += m.amount
      cur.bottles += m.bottles
      cur.moments += 1
      by.set(key, cur)
    }
  }
  if (by.size === 0) return []

  const keys = [...by.keys()].sort()
  const first = keys[0]
  const now = new Date()
  const last = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // Walk month by month from the first one to this one, so empty months exist.
  const out: MonthTotal[] = []
  let [y, mo] = first.split('-').map(Number)
  for (let guard = 0; guard < 600; guard++) {
    const key = `${y}-${String(mo).padStart(2, '0')}`
    out.push(by.get(key) ?? { month: key, amount: 0, bottles: 0, moments: 0 })
    if (key >= last) break
    mo += 1
    if (mo > 12) { mo = 1; y += 1 }
  }

  const trimmed = months > 0 ? out.slice(-months) : out
  return trimmed.map(m => ({ ...m, amount: +m.amount.toFixed(2) }))
}
