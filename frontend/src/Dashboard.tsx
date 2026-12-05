/**
 * The dashboard, "Sales at a glance" (R-DASH-1 to 8), as in mockup D: the headline figures
 * beside the revenue chart, the funnel beside the won and lost bars, then follow-ups and
 * recent activity. Every figure comes from /api/dashboard, worked out when the page loads.
 */

import { useNavigate, Link } from 'react-router'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Funnel,
  FunnelChart,
  Line,
  ReferenceArea,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  useDashboard,
  useMeta,
  useSetDone,
  type Activity,
  type Dashboard as DashboardData,
  type StageKey,
} from './api'
import {
  STAGE_NAMES,
  STAGES,
  cx,
  formatDay,
  formatLongDate,
  formatMoney,
  formatMoneyShort,
  formatWhen,
  isOverdue,
  monthLabel,
  monthYear,
  overdueText,
  plural,
} from './lib'
import { Checkbox } from './fields'
import { KIND_LABELS, LoadError, Skeleton, errorMessage, useToast } from './ui'

// Chart colours, from docs/BRAND.md and spec §6.2.
const WON_LINE = '#057A5B' // --primary-ink
const WON_FILL = '#06D6A0' // --primary
const FORECAST = '#118AB2' // --info
const LOST = '#8FA3A9' // --neutral
const GRID = '#E1E8EA' // --line
const AXIS = {
  fill: '#4E6872',
  fontSize: 11,
  fontFamily: 'JetBrains Mono, ui-monospace, monospace',
}

// ---------------------------------------------------------------- shared chart pieces

function ChartTooltip({ label, lines }: { label: string; lines: string[] }) {
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{label}</div>
      {lines.map((line) => (
        <div key={line} className="chart-tooltip-value">
          {line}
        </div>
      ))}
    </div>
  )
}

/** The same figures as a chart, as a table for screen readers (R-DASH-8). */
function HiddenTable({
  caption,
  head,
  rows,
}: {
  caption: string
  head: string[]
  rows: (string | number)[][]
}) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={String(row[0])}>
            {row.map((cell, i) =>
              i === 0 ? (
                <th key={i} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={i}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------- the hero: figures and revenue

function Figures({ data }: { data: DashboardData }) {
  const { open, won_this_month: month, won_last_month: last, win_rate: rate } = data
  return (
    <div className="figures">
      <div>
        <div className="figure-label">Open pipeline</div>
        <div className="figure-value figure-value-big">{formatMoney(open.value)}</div>
        <div className="figure-note">
          {plural(open.count, 'open deal')}
          {open.late > 0 && <span className="badge badge-late">{open.late} late</span>}
        </div>
      </div>
      <div>
        <div className="figure-label">Expected revenue</div>
        <div className="figure-value">{formatMoney(data.expected_revenue)}</div>
        <div className="figure-note">Value × probability of close</div>
      </div>
      <div>
        <div className="figure-label">Won this month</div>
        <div className="figure-value">{formatMoney(month.value)}</div>
        <div className="figure-note">
          {plural(month.count, 'deal')} · last month {formatMoney(last.value)}
        </div>
      </div>
      <div>
        <div className="figure-label">Win rate</div>
        <div className="figure-value">
          {rate.percent == null ? '–' : `${Math.round(rate.percent)}%`}
        </div>
        <div className="figure-note">
          {rate.won + rate.lost === 0
            ? 'No deals closed in 12 months'
            : `${rate.won} won, ${rate.lost} lost in 12 months`}
        </div>
      </div>
    </div>
  )
}

interface RevenueRow {
  month: string
  won: number | null
  expected: number | null
  forecast: boolean
}

function RevenueChart({ data }: { data: DashboardData }) {
  const rows: RevenueRow[] = [
    ...data.monthly.map((m) => ({
      month: m.month,
      won: m.won_value,
      expected: null,
      forecast: false,
    })),
    ...data.forecast.map((f) => ({
      month: f.month,
      won: null,
      expected: f.expected,
      forecast: true,
    })),
  ]
  // The dashed line starts from this month's point, so the two lines join.
  const lastActual = data.monthly.length - 1
  if (lastActual >= 0 && data.forecast.length)
    rows[lastActual] = { ...rows[lastActual], expected: rows[lastActual].won }
  const first = data.forecast[0]?.month
  const end = data.forecast.at(-1)?.month

  return (
    <div className="hero-chart">
      <div className="panel-head">
        <h2>Revenue won by month</h2>
        <ul className="legend" aria-label="Legend">
          <li>
            <span className="dot" style={{ background: WON_LINE }} aria-hidden="true" />
            Won
          </li>
          <li>
            <span className="legend-dash" aria-hidden="true" />
            Expected from open deals
          </li>
        </ul>
      </div>
      <ComposedChart
        responsive
        style={{ width: '100%', height: 380 }}
        data={rows}
        margin={{ top: 16, right: 4, bottom: 0, left: 0 }}
        title="Revenue won by month, and expected for the next 3 months"
      >
        <defs>
          <linearGradient id="won-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={WON_FILL} stopOpacity={0.32} />
            <stop offset="100%" stopColor={WON_FILL} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID} />
        {first && end && (
          <ReferenceArea
            x1={first}
            x2={end}
            ifOverflow="visible"
            shape={({
              x,
              y,
              width,
              height,
            }: {
              x?: number
              y?: number
              width?: number
              height?: number
            }) => {
              // A pale band behind the forecast months, from halfway after this month to the edge.
              const step = (width ?? 0) / Math.max(1, data.forecast.length - 1)
              return (
                <rect
                  x={(x ?? 0) - step / 2}
                  y={y}
                  width={(width ?? 0) + step / 2 + 16}
                  height={height}
                  rx={6}
                  fill={FORECAST}
                  fillOpacity={0.05}
                />
              )
            }}
          />
        )}
        <XAxis
          dataKey="month"
          tickFormatter={monthLabel}
          axisLine={false}
          tickLine={false}
          tick={AXIS}
          tickMargin={8}
          padding={{ left: 0, right: 12 }}
        />
        <YAxis
          tickFormatter={formatMoneyShort}
          axisLine={false}
          tickLine={false}
          tick={AXIS}
          width={52}
        />
        <Tooltip
          cursor={{ stroke: WON_LINE, strokeDasharray: '2 3' }}
          content={({ active, payload }) => {
            const row = active ? (payload?.[0]?.payload as RevenueRow | undefined) : undefined
            if (!row) return null
            return row.forecast ? (
              <ChartTooltip
                label={monthYear(row.month)}
                lines={[`${formatMoney(row.expected ?? 0)} expected`]}
              />
            ) : (
              <ChartTooltip
                label={monthYear(row.month)}
                lines={[`${formatMoney(row.won ?? 0)} won`]}
              />
            )
          }}
        />
        <Area
          type="monotone"
          dataKey="won"
          name="Won"
          stroke={WON_LINE}
          strokeWidth={2.5}
          fill="url(#won-fade)"
          dot={{ r: 4, fill: WON_LINE, stroke: '#fff', strokeWidth: 2 }}
          activeDot={{ r: 6, fill: '#fff', stroke: WON_LINE, strokeWidth: 2 }}
          isAnimationActive={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="expected"
          name="Expected from open deals"
          stroke={FORECAST}
          strokeWidth={2.5}
          strokeDasharray="5 6"
          strokeLinecap="round"
          dot={false}
          activeDot={{ r: 5, fill: '#fff', stroke: FORECAST, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </ComposedChart>
      <HiddenTable
        caption="Revenue won by month, and expected from open deals"
        head={['Month', 'Won', 'Expected from open deals']}
        rows={[
          ...data.monthly.map((m) => [monthYear(m.month), formatMoney(m.won_value), '']),
          ...data.forecast.map((f) => [monthYear(f.month), '', formatMoney(f.expected)]),
        ]}
      />
    </div>
  )
}

// ---------------------------------------------------------------- the funnel

const FUNNEL_HEIGHT = 320
const MIN_LAYER = 70 // px, so a small stage is still a visible layer

interface FunnelRow {
  stage: StageKey
  name: string
  value: number
  count: number
  conversion: number | null
  fill: string
}

/** One layer: a trapezoid with a 2px gap above and below, and softened corners. */
function Layer(props: {
  x?: number
  y?: number
  upperWidth?: number
  lowerWidth?: number
  height?: number
  payload?: FunnelRow
  last?: boolean
}) {
  const { x = 0, y = 0, upperWidth = 0, height = 0, payload } = props
  if (!payload) return null
  const centre = x + upperWidth / 2
  const top = Math.max(upperWidth, MIN_LAYER)
  const bottom = payload.stage === 'won' ? top * 0.82 : Math.max(props.lowerWidth ?? 0, MIN_LAYER)
  const y1 = y + 4
  const y2 = y + height - 4
  return (
    <path
      d={`M${centre - top / 2},${y1} L${centre + top / 2},${y1} L${centre + bottom / 2},${y2} L${centre - bottom / 2},${y2} Z`}
      fill={payload.fill}
      stroke={payload.fill}
      strokeWidth={6}
      strokeLinejoin="round"
    />
  )
}

function SalesFunnel({ data, fills }: { data: DashboardData; fills: Record<StageKey, string> }) {
  const navigate = useNavigate()
  const rows: FunnelRow[] = data.funnel.map((f) => ({
    ...f,
    name: STAGE_NAMES[f.stage],
    fill: fills[f.stage],
  }))
  const share = (f: FunnelRow) =>
    f.conversion == null ? 'Every deal' : `${Math.round(f.conversion)}% of previous`
  return (
    <section className="panel" aria-labelledby="funnel-title">
      <div className="panel-head">
        <h2 id="funnel-title">Sales funnel</h2>
        <span className="panel-sub">
          Value reaching each stage · open deals and deals closed in the last 12 months
        </span>
      </div>
      <div className="funnel">
        <ol className="funnel-labels" aria-hidden="true">
          {rows.map((f) => (
            <li key={f.stage}>
              <span className="funnel-stage">{f.name}</span>
              <span className="funnel-count mono">{plural(f.count, 'deal')}</span>
            </li>
          ))}
        </ol>
        <FunnelChart
          responsive
          className="funnel-chart"
          style={{ width: '100%', height: FUNNEL_HEIGHT }}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          title="Sales funnel. Choose a layer to open the pipeline."
          onClick={() => navigate('/pipeline')}
        >
          <Tooltip
            cursor={false}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as FunnelRow | undefined) : undefined
              return row ? (
                <ChartTooltip
                  label={row.name}
                  lines={[`${formatMoney(row.value)} · ${plural(row.count, 'deal')}`, share(row)]}
                />
              ) : null
            }}
          />
          <Funnel
            dataKey="value"
            nameKey="name"
            data={rows}
            lastShapeType="rectangle"
            shape={Layer}
            isAnimationActive={false}
          />
        </FunnelChart>
        <ol className="funnel-values" aria-hidden="true">
          {rows.map((f) => (
            <li key={f.stage}>
              <span className="funnel-value mono">{formatMoney(f.value)}</span>
              <span className="funnel-share mono">{share(f)}</span>
            </li>
          ))}
        </ol>
      </div>
      <HiddenTable
        caption="Sales funnel: value reaching each stage"
        head={['Stage', 'Deals', 'Value', 'Share of the stage before']}
        rows={rows.map((f) => [f.name, f.count, formatMoney(f.value), share(f)])}
      />
      <p className="funnel-link">
        <Link to="/pipeline">Open the pipeline</Link>
      </p>
    </section>
  )
}

// ---------------------------------------------------------------- won and lost

function WonLostChart({ data }: { data: DashboardData }) {
  return (
    <section className="panel" aria-labelledby="won-lost-title">
      <div className="panel-head">
        <h2 id="won-lost-title">Deals won and lost</h2>
        <ul className="legend" aria-label="Legend">
          <li>
            <span className="dot" style={{ background: WON_FILL }} aria-hidden="true" />
            Won
          </li>
          <li>
            <span className="dot" style={{ background: LOST }} aria-hidden="true" />
            Lost
          </li>
        </ul>
      </div>
      <BarChart
        responsive
        style={{ width: '100%', height: FUNNEL_HEIGHT }}
        data={data.monthly}
        barGap={4}
        margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
        title="Deals won and lost each month"
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="month"
          tickFormatter={monthLabel}
          axisLine={false}
          tickLine={false}
          tick={AXIS}
        />
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={AXIS} width={32} />
        <Tooltip
          cursor={{ fill: 'rgba(7, 59, 76, 0.04)' }}
          content={({ active, payload }) => {
            const row = active
              ? (payload?.[0]?.payload as DashboardData['monthly'][number] | undefined)
              : undefined
            return row ? (
              <ChartTooltip
                label={monthYear(row.month)}
                lines={[`${row.won_count} won · ${row.lost_count} lost`]}
              />
            ) : null
          }}
        />
        <Bar
          dataKey="won_count"
          name="Won"
          fill={WON_FILL}
          radius={[4, 4, 0, 0]}
          barSize={15}
          isAnimationActive={false}
        />
        <Bar
          dataKey="lost_count"
          name="Lost"
          fill={LOST}
          radius={[4, 4, 0, 0]}
          barSize={15}
          isAnimationActive={false}
        />
      </BarChart>
      <HiddenTable
        caption="Deals won and lost each month"
        head={['Month', 'Won', 'Lost']}
        rows={data.monthly.map((m) => [monthYear(m.month), m.won_count, m.lost_count])}
      />
    </section>
  )
}

// ---------------------------------------------------------------- follow-ups and recent activity

/** What an activity is about, as links: the deal or the contact, then the organization. */
function About({ a }: { a: Activity }) {
  const record = a.deal_id ? (
    <Link to={`/deals/${a.deal_id}`}>{a.deal_name}</Link>
  ) : a.contact_id ? (
    <Link to={`/contacts/${a.contact_id}`}>{a.contact_name}</Link>
  ) : null
  return (
    <>
      {record}
      {record && a.organization_name && ' · '}
      {a.organization_name}
    </>
  )
}

function FollowUps({ data }: { data: DashboardData }) {
  const toast = useToast()
  const setDone = useSetDone()
  const soon = data.follow_ups.length - data.follow_ups_overdue
  return (
    <section className="panel" aria-labelledby="follow-ups-title">
      <div className="panel-head">
        <h2 id="follow-ups-title">Follow-ups</h2>
        <span className="panel-sub">
          {data.follow_ups_overdue > 0 && (
            <>
              <span className="badge badge-late">{data.follow_ups_overdue} overdue</span>{' '}
              {soon > 0 && 'and '}
            </>
          )}
          {(soon > 0 || data.follow_ups_overdue === 0) && `${soon} due in the next 7 days`}
        </span>
      </div>
      {data.follow_ups.length === 0 ? (
        <p className="muted empty-small">No follow-ups due this week.</p>
      ) : (
        // Every follow-up is listed (R-DASH-5); a long list scrolls inside the panel.
        <ul className="list follow-up-list">
          {data.follow_ups.map((a) => {
            const overdue = isOverdue(a.follow_up_date, a.done, data.today)
            return (
              <li key={a.id} className={cx('follow-up', overdue && 'follow-up-overdue')}>
                <Checkbox
                  checked={false}
                  label={`Done: ${a.description}`}
                  onChange={(done) =>
                    setDone.mutate(
                      { id: a.id, done },
                      {
                        onSuccess: () => toast('Follow-up done'),
                        onError: (error) =>
                          toast(`Not saved. ${errorMessage(error)}`, { tone: 'error' }),
                      },
                    )
                  }
                />
                <div className="follow-up-main">
                  <div className="follow-up-text">{a.description}</div>
                  <div className="follow-up-sub">
                    <About a={a} />
                  </div>
                </div>
                <div className="follow-up-date">
                  {overdue
                    ? `${formatDay(a.follow_up_date!, data.today)} · ${overdueText(a.follow_up_date!, data.today)}`
                    : a.follow_up_date === data.today
                      ? 'Today'
                      : formatDay(a.follow_up_date!, data.today)}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const STAGE_CHANGE = /^Moved from (.+) to (.+)$/

function RecentActivity({ data }: { data: DashboardData }) {
  return (
    <section className="panel" aria-labelledby="recent-title">
      <div className="panel-head">
        <h2 id="recent-title">Recent activity</h2>
        <span className="panel-sub">Latest 10</span>
      </div>
      {data.recent_activity.length === 0 ? (
        <p className="muted empty-small">Nothing logged yet.</p>
      ) : (
        <ol className="list">
          {data.recent_activity.map((a) => {
            const moved = a.kind === 'stage_change' ? STAGE_CHANGE.exec(a.description) : null
            const to = moved && STAGES.find((s) => STAGE_NAMES[s] === moved[2])
            return (
              <li key={a.id} className="activity-row">
                <time className="activity-when" dateTime={a.occurred_at}>
                  {formatWhen(a.occurred_at, data.today)}
                </time>
                <div>
                  <div>
                    {moved && to ? (
                      <>
                        <span className="sr-only">Moved to </span>
                        <span className={cx('pill', `stage-${to}`)}>{moved[2]}</span> from{' '}
                        {moved[1]}
                      </>
                    ) : (
                      <>
                        <span className="sr-only">{KIND_LABELS[a.kind]}: </span>
                        {a.description}
                      </>
                    )}
                  </div>
                  <div className="activity-on">
                    <About a={a} />
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- the page

function DashboardSkeleton() {
  return (
    <>
      <div className="panel hero" aria-busy="true">
        <Skeleton rows={8} height={22} />
        <Skeleton rows={1} height={380} />
      </div>
      <div className="row-2">
        <div className="panel">
          <Skeleton rows={1} height={320} />
        </div>
        <div className="panel">
          <Skeleton rows={1} height={320} />
        </div>
      </div>
    </>
  )
}

export default function Dashboard() {
  const meta = useMeta().data!
  const { data, error, refetch } = useDashboard()
  const fills = Object.fromEntries(meta.stages.map((s) => [s.key, s.fill])) as Record<
    StageKey,
    string
  >
  if (error && !data) return <LoadError error={error} onRetry={() => void refetch()} />

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Sales at a glance</h1>
          <p className="page-accent">{formatLongDate(meta.today)}</p>
        </div>
      </div>
      {data ? (
        <>
          <section className="panel hero" aria-label="Headline figures and revenue">
            <Figures data={data} />
            <RevenueChart data={data} />
          </section>
          <div className="row-2">
            <SalesFunnel data={data} fills={fills} />
            <WonLostChart data={data} />
          </div>
          <div className="row-2">
            <FollowUps data={data} />
            <RecentActivity data={data} />
          </div>
        </>
      ) : (
        <DashboardSkeleton />
      )}
    </main>
  )
}
