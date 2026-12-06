/**
 * The pipeline board (R-PIPE). Built for speed at 10× the sample data (plan risk 1):
 *
 * - One DndContext, with one draggable area per column. Pressing a card inside it starts the
 *   drag, so the cards themselves are plain memoized items that don't subscribe to dnd-kit and
 *   don't re-render when a drag starts or ends. (A useDraggable per card made every card
 *   re-render on each drop: about 50 ms at 10× in development.)
 * - The lifted card is drawn once, and it and the line showing where it will land are moved
 *   directly in the DOM as the pointer moves: no React renders until the drop.
 * - Where it lands is worked out from the pointer and the cards' positions on screen, with a
 *   binary search.
 * - Cards use `content-visibility: auto`, so the browser skips cards that are off screen.
 * - A drop updates the cached board at once with applyMove(), then saves (risk 3). Deals are
 *   shared by id between versions of the board (shareBoard), so only the moved card is new.
 */

import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useQueryClient } from '@tanstack/react-query'
import { Calendar, Plus } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  ApiError,
  keys,
  useMeta,
  useMoveDeal,
  usePipeline,
  type Board,
  type Column,
  type Deal,
  type StageKey,
} from './api'
import { DealFormPanel } from './forms'
import {
  STAGE_NAMES,
  applyMove,
  cx,
  formatDate,
  formatMoney,
  initials,
  isOpen,
  isSamePlace,
  neighboursAt,
  plural,
  stageColour,
} from './lib'
import { LateBadge, LoadError, Skeleton, errorMessage, useFadeWhenMore, useToast } from './ui'

// ---------------------------------------------------------------- cards

interface CardProps {
  deal: Deal
  fill: string
  today: string
}

/** The card's box. It sits on the list item itself, because `content-visibility` would clip a child's shadow. */
const cardClass = (deal: Deal) =>
  cx('card', !isOpen(deal.stage) && 'card-mini', deal.is_late && 'card-late')

const CardBody = memo(function CardBody({
  deal,
  fill,
  today,
  overlay,
}: CardProps & { overlay?: boolean }) {
  const link = (
    <Link
      className="card-name"
      to={`/deals/${deal.id}`}
      draggable={false}
      tabIndex={overlay ? -1 : undefined}
    >
      {deal.name}
    </Link>
  )
  if (!isOpen(deal.stage)) {
    return (
      <>
        <div className="card-row">
          {link}
          <span className="mono card-value">{formatMoney(deal.value)}</span>
        </div>
        <div className="card-org">
          {[deal.organization_name, formatDate(deal.close_date, today)].filter(Boolean).join(' · ')}
        </div>
      </>
    )
  }
  return (
    <>
      <div className="card-row">
        {link}
        {deal.is_late && <LateBadge />}
      </div>
      {deal.organization_name && <div className="card-org">{deal.organization_name}</div>}
      <div className="card-figures">
        <span className="mono card-value">{formatMoney(deal.value)}</span>
        <span className="probability-bar" aria-hidden="true">
          <i style={{ width: `${deal.probability}%`, background: fill }} />
        </span>
        <span className="mono card-probability">
          <span className="sr-only">Probability </span>
          {deal.probability}%
        </span>
      </div>
      <div className="card-foot">
        {deal.close_date && (
          <span className="card-date mono">
            <Calendar aria-hidden="true" />
            <span className="sr-only">Close date </span>
            {formatDate(deal.close_date, today)}
          </span>
        )}
        {deal.contact_name && (
          <span className="avatar" title={deal.contact_name}>
            <span aria-hidden="true">{initials(deal.contact_name)}</span>
            <span className="sr-only">Main contact {deal.contact_name}</span>
          </span>
        )}
      </div>
    </>
  )
})

const DealCard = memo(function DealCard(props: CardProps) {
  return (
    <li data-deal-id={props.deal.id} className={cardClass(props.deal)}>
      <CardBody {...props} />
    </li>
  )
})

/**
 * A column's list of cards, and the one draggable that pressing any of its cards starts.
 * When dnd-kit re-renders it, `children` are the same elements, so the cards are skipped.
 */
function DragArea({ stage, children }: { stage: StageKey; children: ReactNode }) {
  const { setNodeRef, listeners } = useDraggable({ id: `column-${stage}` })
  const fade = useFadeWhenMore<HTMLOListElement>()
  const ref = useCallback(
    (node: HTMLOListElement | null) => {
      setNodeRef(node)
      fade(node)
    },
    [setNodeRef, fade],
  )
  return (
    <ol
      ref={ref}
      className="cards"
      aria-label={`${STAGE_NAMES[stage]} deals`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-deal-id]')) listeners?.onPointerDown?.(e)
      }}
    >
      {children}
    </ol>
  )
}

// ---------------------------------------------------------------- columns

const BoardColumn = memo(function BoardColumn({
  column,
  fill,
  openValue,
  today,
  onAdd,
}: {
  column: Column
  fill: string
  openValue: number
  today: string
  onAdd: (stage: StageKey) => void
}) {
  const closed = !isOpen(column.stage)
  const titleId = `column-${column.stage}`
  return (
    <section
      className={cx('column', closed && 'column-closed')}
      data-column={column.stage}
      aria-labelledby={titleId}
    >
      <header className="column-head">
        <h2 className="column-name" id={titleId}>
          <span className="dot" style={{ background: fill }} aria-hidden="true" />
          {STAGE_NAMES[column.stage]}
          <span className="column-count mono" aria-label={plural(column.count, 'deal')}>
            {column.count}
          </span>
        </h2>
        {closed ? (
          <div className="meter-space" />
        ) : (
          <div className="meter" aria-hidden="true">
            <i
              style={{
                width: `${openValue ? (100 * column.value) / openValue : 0}%`,
                background: fill,
              }}
            />
          </div>
        )}
        <div className="column-figures mono">
          <b>
            <span className="sr-only">Value </span>
            {formatMoney(column.value)}
          </b>
          <span>
            {closed ? (
              'last 30 days'
            ) : (
              <>
                {formatMoney(column.expected)} <span aria-hidden="true">exp.</span>
                <span className="sr-only">expected</span>
              </>
            )}
          </span>
        </div>
      </header>
      <div className="lane">
        <DragArea stage={column.stage}>
          {column.deals.map((deal) => (
            <DealCard key={deal.id} deal={deal} fill={fill} today={today} />
          ))}
        </DragArea>
        {closed && (
          <p className="lane-note">
            Closed in the last 30 days ·{' '}
            <Link to={`/deals?stage=${column.stage}`}>See all in Deals</Link>
          </p>
        )}
        <button type="button" className="lane-add" onClick={() => onAdd(column.stage)}>
          <Plus aria-hidden="true" />
          Add deal<span className="sr-only"> to {STAGE_NAMES[column.stage]}</span>
        </button>
      </div>
    </section>
  )
})

// ---------------------------------------------------------------- where a card will land

interface Target {
  stage: StageKey
  index: number
}

const EDGE = 48 // px from a scrolling edge where dragging scrolls it

/** The column under the pointer, the index the card would take there, and where to draw the line. */
function findTarget(boardEl: HTMLElement, activeId: number, x: number, y: number) {
  const boardRect = boardEl.getBoundingClientRect()
  if (y < boardRect.top - 60 || y > boardRect.bottom + 20) return null
  for (const columnEl of boardEl.querySelectorAll<HTMLElement>('[data-column]')) {
    const rect = columnEl.getBoundingClientRect()
    if (x < rect.left - 7 || x > rect.right + 7) continue
    const list = columnEl.querySelector<HTMLElement>('.cards')!
    const cards = [...list.children].filter(
      (el) => Number((el as HTMLElement).dataset.dealId) !== activeId,
    ) as HTMLElement[]
    // The first card whose middle is below the pointer: cards are in order, so binary search.
    let low = 0
    let high = cards.length
    while (low < high) {
      const mid = (low + high) >> 1
      const r = cards[mid].getBoundingClientRect()
      if (r.top + r.height / 2 < y) low = mid + 1
      else high = mid
    }
    const listRect = list.getBoundingClientRect()
    let lineY: number
    if (cards.length === 0) lineY = listRect.top + 2
    else if (low < cards.length) lineY = cards[low].getBoundingClientRect().top - 4
    else lineY = cards[cards.length - 1].getBoundingClientRect().bottom + 4
    lineY = Math.min(Math.max(lineY, listRect.top), listRect.bottom)
    return {
      target: { stage: columnEl.dataset.column as StageKey, index: low },
      line: { x: listRect.left + 4, width: listRect.width - 8, y: lineY },
      list,
    }
  }
  return null
}

// ---------------------------------------------------------------- the board

export default function Pipeline() {
  const meta = useMeta().data!
  const { data: board, error, refetch } = usePipeline()
  const client = useQueryClient()
  const toast = useToast()
  const [adding, setAdding] = useState<StageKey | null>(null)
  const [lifted, setLifted] = useState<{ deal: Deal; width: number; x: number; y: number } | null>(
    null,
  )
  const boardRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const liftedRef = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const grab = useRef({ x: 0, y: 0 }) // where on the card it was picked up
  const pointer = useRef({ x: 0, y: 0 })
  const target = useRef<Target | null>(null)
  const dragging = useRef<number | null>(null)
  const frame = useRef(0)
  const justDropped = useRef(false)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const move = useMoveDeal({
    onFailed: (failure) =>
      toast(
        failure instanceof ApiError && failure.status === 409
          ? 'The board had changed, so the move was undone and the board reloaded.'
          : `The move wasn't saved. ${errorMessage(failure)}`,
        { tone: 'error' },
      ),
    onMoved: (deal, vars) => {
      if (vars.stage === 'won' || vars.stage === 'lost') {
        if (
          vars.snapshot?.columns
            .find((c) => c.stage === vars.stage)
            ?.deals.some((d) => d.id === deal.id)
        )
          return
        toast(`${deal.name} moved to ${STAGE_NAMES[vars.stage]}`, {
          description: 'Close date set to today',
        })
      }
    },
  })

  // While dragging: follow the pointer, scroll the column or board near its edges, move the line.
  const startTracking = useCallback(() => {
    const track = () => {
      const boardEl = boardRef.current
      const id = dragging.current
      if (!boardEl || id == null) return
      const { x, y } = pointer.current
      if (liftedRef.current)
        liftedRef.current.style.transform = `translate(${x - grab.current.x}px, ${y - grab.current.y}px) rotate(2deg)`
      const found = findTarget(boardEl, id, x, y)
      const line = lineRef.current!
      if (found) {
        const listRect = found.list.getBoundingClientRect()
        if (y > listRect.bottom - EDGE && y < listRect.bottom + EDGE)
          found.list.scrollTop += Math.ceil((y - (listRect.bottom - EDGE)) / 4)
        else if (y < listRect.top + EDGE && y > listRect.top - EDGE)
          found.list.scrollTop -= Math.ceil((listRect.top + EDGE - y) / 4)
        target.current = found.target
        line.style.transform = `translate(${found.line.x}px, ${found.line.y - 1}px)`
        line.style.width = `${found.line.width}px`
        line.style.display = 'block'
      } else {
        target.current = null
        line.style.display = 'none'
      }
      const boardRect = boardEl.getBoundingClientRect()
      if (x > boardRect.right - EDGE) boardEl.scrollLeft += 12
      else if (x < boardRect.left + EDGE) boardEl.scrollLeft -= 12
      frame.current = requestAnimationFrame(track)
    }
    frame.current = requestAnimationFrame(track)
  }, [])

  const onPointerMove = useCallback((e: PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY }
  }, [])

  const stopTracking = useCallback(() => {
    cancelAnimationFrame(frame.current)
    window.removeEventListener('pointermove', onPointerMove)
    dragging.current = null
    ghost.current?.classList.remove('card-ghost')
    ghost.current = null
    if (lineRef.current) lineRef.current.style.display = 'none'
  }, [onPointerMove])

  useEffect(() => stopTracking, [stopTracking])

  const onDragStart = (event: DragStartEvent) => {
    const start = event.activatorEvent as PointerEvent
    const cardEl = (start.target as HTMLElement).closest<HTMLElement>('[data-deal-id]')
    const board = client.getQueryData<Board>(keys.pipeline)
    const id = Number(cardEl?.dataset.dealId)
    const deal = board?.columns.flatMap((c) => c.deals).find((d) => d.id === id)
    if (!cardEl || !deal) return
    const rect = cardEl.getBoundingClientRect()
    grab.current = { x: start.clientX - rect.left, y: start.clientY - rect.top }
    pointer.current = { x: start.clientX, y: start.clientY }
    dragging.current = id
    target.current = null
    ghost.current = cardEl
    cardEl.classList.add('card-ghost')
    window.addEventListener('pointermove', onPointerMove)
    startTracking()
    setLifted({ deal, width: rect.width, x: rect.left, y: rect.top })
  }

  const onDragEnd = () => {
    const id = dragging.current
    // Work out the last position from the pointer as it was released.
    if (id != null && boardRef.current)
      target.current =
        findTarget(boardRef.current, id, pointer.current.x, pointer.current.y)?.target ?? null
    const drop = target.current
    stopTracking()
    setLifted(null)
    justDropped.current = true
    setTimeout(() => (justDropped.current = false), 0)
    const current = client.getQueryData<Board>(keys.pipeline)
    if (id == null || !drop || !current) return
    const { beforeId, afterId } = neighboursAt(current, id, drop.stage, drop.index)
    const vars = { dealId: id, stage: drop.stage, beforeId, afterId }
    if (isSamePlace(current, vars)) return
    void client.cancelQueries({ queryKey: keys.pipeline })
    client.setQueryData(keys.pipeline, applyMove(current, vars, meta.today))
    move.mutate({ ...vars, snapshot: current })
  }

  const onAdd = useCallback((stage: StageKey) => setAdding(stage), [])

  if (error && !board) return <LoadError error={error} onRetry={() => void refetch()} />

  return (
    <main className="page page-pipeline">
      <div className="page-head">
        <h1>Pipeline</h1>
      </div>
      <section className="panel summary" aria-label="Open deals">
        {board ? (
          <>
            <div className="summary-figure">
              <span className="summary-label">Open deals</span>
              <b className="mono">{board.totals.count.toLocaleString('en-US')}</b>
            </div>
            <div className="summary-figure">
              <span className="summary-label">Open value</span>
              <b className="mono">{formatMoney(board.totals.value)}</b>
            </div>
            <div className="summary-figure">
              <span className="summary-label">Expected revenue</span>
              <b className="mono">{formatMoney(board.totals.expected)}</b>
            </div>
            <div className="summary-figure summary-late">
              <span className="summary-label">Late</span>
              <b className="mono">{plural(board.totals.late, 'deal')}</b>
            </div>
            <p className="summary-hint">
              Drag a card to change its stage. Totals update as soon as it lands.
            </p>
          </>
        ) : (
          <Skeleton rows={1} height={40} />
        )}
      </section>

      {board ? (
        <DndContext
          sensors={sensors}
          autoScroll={false}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            stopTracking()
            setLifted(null)
          }}
        >
          <div
            className="board"
            ref={boardRef}
            onClickCapture={(e) => {
              // A drop can end over a link; that shouldn't open it.
              if (justDropped.current) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
          >
            {board.columns.map((column) => (
              <BoardColumn
                key={column.stage}
                column={column}
                fill={stageColour(column.stage)}
                openValue={board.totals.value}
                today={meta.today}
                onAdd={onAdd}
              />
            ))}
          </div>
        </DndContext>
      ) : (
        <div className="board">
          {meta.stages.map((s) => (
            <div key={s.key} className={cx('column', !s.open && 'column-closed')}>
              <Skeleton rows={4} height={96} />
            </div>
          ))}
        </div>
      )}
      <div className="drop-line" ref={lineRef} aria-hidden="true" />
      {lifted && (
        <div
          ref={liftedRef}
          className="lifted"
          style={{ width: lifted.width, transform: `translate(${lifted.x}px, ${lifted.y}px)` }}
          aria-hidden="true"
        >
          <div className={cx(cardClass(lifted.deal), 'card-overlay')}>
            <CardBody
              deal={lifted.deal}
              fill={stageColour(lifted.deal.stage)}
              today={meta.today}
              overlay
            />
          </div>
        </div>
      )}

      <DealFormPanel
        open={adding != null}
        defaults={{ stage: adding ?? 'new' }}
        onClose={() => setAdding(null)}
      />
    </main>
  )
}
