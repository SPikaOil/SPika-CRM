'use client'

import { TrendingUp, TrendingDown, Minus, CalendarClock, Package } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import type { OrderFlow, ProductTrend } from '@/lib/order-flow'

/**
 * Order flow for one customer: when they buy, for how much, and what.
 *
 * The rhythm card above this answers "how often". This answers the rest, and
 * every number comes out of `lib/order-flow.ts` — the same file the Order Flow
 * list across all customers uses, so the two can never disagree.
 *
 * It keeps saying what it does not know. Under four buying moments there is no
 * honest trend, and the panel says so instead of drawing a line through two
 * dots.
 *
 * Laid out on her instruction of 2026-11-08, word for word: six boxes — Last
 * order, Next expected order, Average per order Value, Average per order
 * Bottles, Everything so far Value, Everything so far Bottles. One number per
 * box. Money and bottles never share a line, because "XCG 649 · 50" reads as
 * one figure cut in half.
 *
 * And it says "bottles", never "fl". Her remark the same day: "wat is FL?
 * flessen? ...fl zou ik eerder denken dat het een valuta is".
 */

const fmtDay = (d: string | null) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

const fmtShort = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('en', { day: 'numeric', month: 'short' })

const fmtMoney = (n: number) =>
  `XCG ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Rounded, for a box that has to hold the figure on one line. */
const fmtMoneyShort = (n: number) => `XCG ${Math.round(n).toLocaleString('en')}`

const TREND_STYLE: Record<ProductTrend, { pill: string; label: string }> = {
  up:      { pill: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300', label: 'More' },
  down:    { pill: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', label: 'Less' },
  flat:    { pill: 'bg-muted text-muted-foreground',                                    label: 'Steady' },
  stopped: { pill: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',         label: 'Stopped' },
  new:     { pill: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',     label: 'New' },
}

/** One bar. A null value is a slot with nothing in it, not a zero. */
interface Bar {
  key: string
  value: number | null
  /** What the mouse says about this bar. */
  title: string
  /** The open gap: still running, so it is drawn apart from the finished ones. */
  open?: boolean
}

/**
 * One chart, one thing, counted from zero.
 *
 * Her verdict of 2026-12-02 on the single chart that used to be here: "de
 * grafieken slaan nergens op". It drew the value of every order on a scale
 * that began just under the smallest one, so at a supermarket ordering the
 * same thing every fortnight, fourteen orders of XCG 652 and one of XCG 615
 * came out as fourteen full bars and one half-height bar. A difference of
 * 5.7% drawn as a collapse.
 *
 * So the floor is zero, always. A customer whose orders really are identical
 * gets a flat row of bars — which is the truth about them — and the chart that
 * does move is the one worth reading.
 *
 * The three charts share one row of moments, so bar seven is the same order in
 * every one of them. The first order has no gap before it, and that slot stays
 * empty instead of shifting the whole row by one.
 */
function FlowChart({
  title, bars, average, averageNote, format, firstLabel, lastLabel,
}: {
  title: string
  bars: Bar[]
  average: number | null
  averageNote: string | null
  format: (n: number) => string
  firstLabel: string
  lastLabel: string
}) {
  const values = bars.map(b => b.value).filter((n): n is number => n != null)
  if (values.length === 0) return null

  const top = Math.max(...values, average ?? 0)
  const height = (v: number) => Math.max(2, (v / (top || 1)) * 96)

  return (
    <div className="pb-1">
      <p className="text-xs font-medium pb-1">{title}</p>
      <div className="flex gap-2">
        {/* The scale. Zero at the bottom, so a bar twice as tall really is
            twice as much. */}
        <div className="flex flex-col justify-between text-[10px] text-muted-foreground shrink-0 h-[96px] text-right w-12">
          <span>{Math.round(top).toLocaleString('en')}</span>
          <span>0</span>
        </div>
        <div className="relative flex items-end gap-1.5 h-[96px] flex-1 overflow-x-auto border-l border-b pl-1.5">
          {/* What normal looks like for this customer, so a bar can be read
              against it without doing arithmetic. */}
          {average != null && average > 0 && (
            <div
              className="absolute left-0 right-0 border-t border-dashed border-muted-foreground/60 pointer-events-none"
              style={{ bottom: `${height(average)}px` }}
            />
          )}
          {/* The slot is capped as well as floored: with fifteen orders a bar
              is about thirty pixels and the cap never bites, but a customer
              with one order would otherwise get a single bar the width of the
              whole card, which reads as a wall rather than as one order. */}
          {bars.map(b => (
            <div
              key={b.key}
              className="min-w-[14px] max-w-[40px] flex-1 h-full flex items-end"
              title={b.title}
            >
              {b.value == null ? null : (
                <div
                  className={`w-full rounded-t ${
                    b.open
                      ? average != null && b.value > average
                        ? 'bg-amber-500/80'
                        : 'bg-muted-foreground/40'
                      : 'bg-red-500/80 hover:bg-red-600'
                  }`}
                  style={{ height: `${height(b.value)}px` }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground pl-14 pt-0.5">
        <span>{firstLabel}</span>
        <span>{lastLabel}</span>
      </div>
      {average != null && (
        <p className="text-[10px] text-muted-foreground pt-0.5">
          Dotted line: {format(average)} on average{averageNote ? `. ${averageNote}` : ''}
        </p>
      )}
    </div>
  )
}

/** One of the six boxes: a label, one number, and at most one line under it. */
function Box({
  label, value, sub, tone = '',
}: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card px-2.5 py-1.5 min-w-0">
      <p className="text-[10px] text-muted-foreground leading-tight truncate">{label}</p>
      <p className={`text-sm font-bold leading-tight truncate ${tone}`}>{value}</p>
      <p className="text-[10px] text-muted-foreground leading-tight truncate">{sub ?? ' '}</p>
    </div>
  )
}

export function OrderFlowPanel({ flow }: { flow: OrderFlow }) {
  const { rhythm } = flow

  if (rhythm.orderMoments === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
        <CalendarClock className="h-10 w-10 opacity-20" />
        <p className="font-medium">No orders yet</p>
        <p className="text-sm">There is nothing to measure until this customer has ordered</p>
      </div>
    )
  }

  const due = flow.daysUntilExpected
  const dueColour =
    due == null ? 'text-muted-foreground'
      : due < 0 ? 'text-red-600'
      : due <= 3 ? 'text-amber-600'
      : 'text-green-600'


  const TrendIcon = flow.trend === 'up' ? TrendingUp : flow.trend === 'down' ? TrendingDown : Minus
  const trendColour =
    flow.trend === 'up' ? 'text-green-600' : flow.trend === 'down' ? 'text-red-600' : 'text-muted-foreground'
  const trendText = flow.trend
    ? `${flow.trendPct != null ? `${flow.trendPct > 0 ? '+' : ''}${flow.trendPct}% ` : ''}last 3 vs the 3 before`
    : 'too few orders for a trend'

  const sinceLast = rhythm.daysSinceLast
  // Newest first: the order you placed yesterday is the one you are looking for.
  const newestFirst = [...flow.moments].reverse()

  // How many finished gaps there are. One order means none, and the boxes say
  // that rather than printing a dash and leaving you guessing why.
  const gapCount = flow.moments.filter(m => m.gapBefore != null).length

  /**
   * The bars, shared by all three charts.
   *
   * The gap chart gets one extra bar on the end: the gap that is still open,
   * counted from the last order to today. Without it the chart only ever shows
   * history, and a customer who has gone quiet looks exactly like one who is
   * on time — the quiet shows up in the space AFTER the last bar, where there
   * is nothing to see.
   */
  const gapBars: Bar[] = flow.moments.map(m => ({
    key: m.date,
    value: m.gapBefore,
    title:
      m.gapBefore == null
        ? `${fmtDay(m.date)} — first order`
        : `${fmtDay(m.date)} — ${m.gapBefore} days after the one before`,
  }))
  if (sinceLast != null && flow.moments.length > 0) {
    gapBars.push({
      key: 'open',
      value: sinceLast,
      open: true,
      title: `${sinceLast} days since the last order, still running`,
    })
  }

  const bottleBars: Bar[] = flow.moments.map(m => ({
    key: m.date,
    value: m.bottles,
    title: `${fmtDay(m.date)} — ${m.bottles} bottles`,
  }))

  const valueBars: Bar[] = flow.moments.map(m => ({
    key: m.date,
    value: m.amount,
    title: `${fmtDay(m.date)} — ${fmtMoney(m.amount)}`,
  }))

  const firstLabel = flow.moments.length ? fmtShort(flow.moments[0].date) : ''
  const lastLabel = flow.moments.length ? fmtShort(flow.moments[flow.moments.length - 1].date) : ''

  return (
    <div className="space-y-2">
      {/* ── Eight boxes, one number each ──
          Her choice of 2026-12-02: two rows of four rather than seven boxes
          squeezed into one row. The top row is WHEN they order, the bottom row
          is HOW MUCH, so the two questions do not sit mixed together. */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Box
          label="Last order"
          value={rhythm.lastOrderDate ? fmtDay(rhythm.lastOrderDate) : '—'}
          sub={sinceLast == null ? undefined : sinceLast === 0 ? 'today' : `${sinceLast} days ago`}
        />
        <Box
          label="Next expected order"
          value={flow.nextExpected ? fmtDay(flow.nextExpected) : 'no rhythm yet'}
          tone={flow.nextExpected ? dueColour : 'text-muted-foreground'}
          sub={
            !flow.nextExpected || due == null
              ? undefined
              : due < 0 ? `${Math.abs(due)} days overdue` : due === 0 ? 'today' : `in ${due} days`
          }
        />
        {/* Her request of 2026-12-02. The AVERAGE over every gap — not the
            median over the last six that predicts the box beside it. Two
            different questions, so two different numbers. */}
        <Box
          label="Ave days between orders"
          value={flow.averageInterval != null ? `${flow.averageInterval} days` : '—'}
          sub={
            gapCount > 0
              ? `over ${gapCount} gap${gapCount === 1 ? '' : 's'}`
              : 'only one order so far'
          }
        />
        <Box
          label="Longest gap ever"
          value={flow.longestInterval != null ? `${flow.longestInterval} days` : '—'}
          sub={
            flow.longestInterval != null && sinceLast != null
              ? sinceLast > flow.longestInterval
                ? 'the current gap is longer'
                : 'what quiet looks like here'
              : undefined
          }
          tone={
            flow.longestInterval != null && sinceLast != null && sinceLast > flow.longestInterval
              ? 'text-red-600'
              : ''
          }
        />
        <Box
          label="Average per order value"
          value={flow.averageAmount != null ? fmtMoneyShort(flow.averageAmount) : '—'}
          sub={
            flow.lastVsAverage != null
              ? `last order ${flow.lastVsAverage > 0 ? '+' : ''}${flow.lastVsAverage}% on that`
              : undefined
          }
        />
        <Box
          label="Average per order bottles"
          value={flow.averageBottles != null ? `${flow.averageBottles} bottles` : '—'}
          sub={`over ${flow.moments.length} order${flow.moments.length === 1 ? '' : 's'}`}
        />
        <Box
          label="Everything so far, value"
          value={fmtMoneyShort(flow.lifetimeValue)}
          sub={trendText}
          tone=""
        />
        <Box
          label="Everything so far, bottles"
          value={`${flow.lifetimeBottles} bottles`}
          sub="sold, samples not counted"
        />
      </div>

      {/* The trend arrow belongs with the money it describes, but it will not
          fit inside the box, so it sits right under the row. */}
      {flow.trend && (
        <p className={`text-[11px] flex items-center gap-1 ${trendColour}`}>
          <TrendIcon className="h-3 w-3 shrink-0" />
          Spending {flow.trend === 'up' ? 'is going up' : flow.trend === 'down' ? 'is going down' : 'is holding steady'}
          {flow.trendPct != null ? ` (${flow.trendPct > 0 ? '+' : ''}${flow.trendPct}% over the last 3 orders)` : ''}
        </p>
      )}

      {/* ── Every order: three pictures, then the figures ──
          One chart per question, her instruction of 2026-12-02: days between
          orders, bottles per order, value per order. Each carries ONE thing and
          carries it big — the rule from 2026-11-08 that a chart with
          everything on it is "echt slecht" still holds, there are simply three
          of them now.

          Stacked and full width on purpose. Side by side would put fifteen
          bars in a third of the screen and send the row off the edge. */}
      <Card size="sm" className="py-0">
        <CardHeader className="pt-2 pb-1">
          <CardTitle className="text-sm">Every order</CardTitle>
        </CardHeader>
        <CardContent className="pb-2.5 space-y-3">
          <FlowChart
            title="Days between orders"
            bars={gapBars}
            average={flow.averageInterval}
            averageNote={
              sinceLast != null && flow.averageInterval != null && sinceLast > flow.averageInterval
                ? `The last bar is the gap running now: ${sinceLast} days and counting.`
                : 'The last bar is the gap running now.'
            }
            format={n => `${Math.round(n)} days`}
            firstLabel={firstLabel}
            lastLabel="now"
          />
          <FlowChart
            title="Bottles per order"
            bars={bottleBars}
            average={flow.averageBottles}
            averageNote={null}
            format={n => `${Math.round(n)} bottles`}
            firstLabel={firstLabel}
            lastLabel={lastLabel}
          />
          <FlowChart
            title="Value per order"
            bars={valueBars}
            average={flow.averageAmount}
            averageNote={null}
            format={fmtMoneyShort}
            firstLabel={firstLabel}
            lastLabel={lastLabel}
          />
          {/* The fourth column has to come out of the other three, or the date
              is cut off on a phone — "Nov 25, ..." tells nobody anything. Value
              and bottles had the slack: a five-figure amount still fits in w-20
              and a bottle count in w-12. Nothing here truncates at 375px. */}
          <div className="flex items-center gap-2 px-1 pb-1 text-[10px] text-muted-foreground border-b">
            <span className="flex-1">Date</span>
            <span className="w-12 text-right">Days</span>
            <span className="w-20 text-right">Value</span>
            <span className="w-12 text-right">Bottles</span>
          </div>
          {/* Eight rows fit without scrolling; a long history scrolls inside
              this box rather than pushing the rest of the tab off screen. */}
          <div className="max-h-52 overflow-y-auto">
            {newestFirst.map(m => (
              <div
                key={m.date}
                className="flex items-center gap-2 px-1 py-0.5 leading-tight border-b last:border-b-0"
              >
                <span className="flex-1 text-xs text-muted-foreground truncate">
                  {fmtDay(m.date)}
                  {m.orders > 1 && <span className="ml-1">({m.orders} orders)</span>}
                </span>
                {/* The gap chart in figures. Her request of 2026-12-02, so the
                    bars can be read as numbers too. Em dash on the first order:
                    there is nothing before it to count from. */}
                <span className="w-12 text-right text-sm tabular-nums text-muted-foreground">
                  {m.gapBefore == null ? '—' : m.gapBefore}
                </span>
                <span className="w-20 text-right text-sm font-medium tabular-nums">
                  {fmtMoneyShort(m.amount)}
                </span>
                <span className="w-12 text-right text-sm tabular-nums">{m.bottles}</span>
              </div>
            ))}
          </div>
          {flow.averageAmount != null && (
            <p className="text-[11px] text-muted-foreground pt-1.5">
              Average {fmtMoney(flow.averageAmount)}
              {flow.averageBottles != null ? ` and ${flow.averageBottles} bottles` : ''} over{' '}
              {flow.moments.length} order{flow.moments.length === 1 ? '' : 's'}
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── What they actually buy ── */}
      <Card size="sm" className="py-0">
        <CardHeader className="pt-2 pb-1">
          <CardTitle className="text-sm flex items-center gap-2">
            <Package className="h-4 w-4 text-muted-foreground" /> What they buy
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-2.5">
          {flow.products.length === 0 ? (
            <p className="text-sm text-muted-foreground">No product lines on these orders.</p>
          ) : (
            flow.products.map(p => (
              <div key={p.sku} className="flex items-center gap-2 py-0.5 leading-tight border-b last:border-b-0">
                {/* Desktop puts the date range on the same line, which is what
                    saves the height. A phone has no room for that, so there it
                    stays underneath — the row is two lines either way. */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{p.name}</p>
                  <p className="text-[11px] text-muted-foreground truncate sm:hidden">
                    {fmtShort(p.firstDate)} — {fmtShort(p.lastDate)}
                  </p>
                </div>
                <p className="text-[11px] text-muted-foreground shrink-0 hidden sm:block">
                  {fmtShort(p.firstDate)} — {fmtShort(p.lastDate)}
                </p>
                <p className="text-sm font-semibold shrink-0 w-14 text-right">{p.units}×</p>
                <Badge className={`text-[10px] shrink-0 w-16 justify-center ${TREND_STYLE[p.trend].pill}`}>
                  {TREND_STYLE[p.trend].label}
                </Badge>
              </div>
            ))
          )}
          {flow.moments.length < 4 && flow.products.length > 0 && (
            <p className="text-[11px] text-muted-foreground pt-1">
              Fewer than four orders, so every product reads Steady — there is not enough history to call
              a direction yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
