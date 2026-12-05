/** F-LIB: the pure helpers in lib.ts. Every date rule is given today; the browser's clock is never used. */

import { describe, expect, it } from 'vitest'
import type { Board, Column, Deal, StageKey } from './api'
import {
  activityBody,
  activitySchema,
  addDays,
  applyMove,
  boardTotals,
  contactBody,
  contactSchema,
  daysBetween,
  dealBody,
  dealSchema,
  expectedRevenue,
  formatDate,
  formatDay,
  formatLongDate,
  formatMoney,
  formatMoneyShort,
  formatPercent,
  formatWhen,
  initials,
  isLate,
  isOverdue,
  isSamePlace,
  monthLabel,
  monthYear,
  neighboursAt,
  normalizeWebsite,
  nowOn,
  organizationBody,
  organizationSchema,
  overdueText,
  parseMoney,
  plural,
  shareBoard,
  STAGES,
} from './lib'

const TODAY = '2026-12-05'

// ---------------------------------------------------------------- formatting

describe('money and percentages', () => {
  it('shows whole dollars with separators', () => {
    expect(formatMoney(12500)).toBe('$12,500')
    expect(formatMoney(0)).toBe('$0')
    expect(formatMoney(1234567)).toBe('$1,234,567')
    expect(formatMoney(749.25)).toBe('$749')
    expect(formatMoney(749.5)).toBe('$750')
  })

  it('shortens money for chart axes', () => {
    expect(formatMoneyShort(1_240_000)).toBe('$1.24M')
    expect(formatMoneyShort(2_000_000)).toBe('$2M')
    expect(formatMoneyShort(156_400)).toBe('$156k')
    expect(formatMoneyShort(900)).toBe('$900')
    expect(formatMoneyShort(0)).toBe('$0')
  })

  it('rounds percentages', () => {
    expect(formatPercent(25)).toBe('25%')
    expect(formatPercent(33.4)).toBe('33%')
    expect(formatPercent(0)).toBe('0%')
    expect(formatPercent(100)).toBe('100%')
  })

  it('counts things in words', () => {
    expect(plural(1, 'deal')).toBe('1 deal')
    expect(plural(0, 'deal')).toBe('0 deals')
    expect(plural(1200, 'deal')).toBe('1,200 deals')
    expect(plural(2, 'activity', 'activities')).toBe('2 activities')
  })

  it('makes initials', () => {
    expect(initials('Priya Natarajan')).toBe('PN')
    expect(initials('Mary Jo van der Berg')).toBe('MB')
    expect(initials('cher')).toBe('C')
    expect(initials(null)).toBe('')
  })
})

describe('dates', () => {
  it('counts days and adds them across month and year ends', () => {
    expect(daysBetween('2026-12-02', TODAY)).toBe(3)
    expect(daysBetween(TODAY, TODAY)).toBe(0)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('shows a date with the year only when it is not this year', () => {
    expect(formatDate('2026-01-31', TODAY)).toBe('31 Jan')
    expect(formatDate('2027-01-31', TODAY)).toBe('31 Jan 2027')
    expect(formatDate('2025-12-05', TODAY)).toBe('5 Dec 2025')
    expect(formatDate(null, TODAY)).toBe('')
  })

  it('shows long dates and days of the week', () => {
    expect(formatLongDate(TODAY)).toBe('Saturday 5 December 2026')
    expect(formatLongDate('2027-01-01')).toBe('Friday 1 January 2027')
    expect(formatDay('2026-12-07', TODAY)).toBe('Mon 7 Dec')
  })

  it('shows when an activity happened, from today', () => {
    expect(formatWhen('2026-12-05T10:42:00', TODAY)).toBe('Today 10:42')
    expect(formatWhen('2026-12-04T16:30:00', TODAY)).toBe('Yesterday, 16:30')
    expect(formatWhen('2026-12-03T15:10:00', TODAY)).toBe('3 Dec, 15:10')
    expect(formatWhen('2027-01-01T09:00:00', '2027-01-02')).toBe('Yesterday, 09:00')
    expect(formatWhen('2026-12-31T09:00:00', '2027-01-02')).toBe('31 Dec 2026, 09:00')
  })

  it('says how overdue a follow-up is', () => {
    expect(overdueText('2026-12-02', TODAY)).toBe('3 days overdue')
    expect(overdueText('2026-12-04', TODAY)).toBe('1 day overdue')
    expect(isOverdue('2026-12-04', false, TODAY)).toBe(true)
    expect(isOverdue(TODAY, false, TODAY)).toBe(false) // due today isn't overdue
    expect(isOverdue('2026-12-04', true, TODAY)).toBe(false) // done
    expect(isOverdue(null, false, TODAY)).toBe(false)
  })

  it('names months', () => {
    expect(monthLabel('2026-01')).toBe('Jan')
    expect(monthYear('2026-10')).toBe('Oct 2026')
  })

  it('puts the browser time of day on the backend date', () => {
    expect(nowOn(TODAY, new Date(2020, 0, 1, 9, 5))).toBe('2026-12-05T09:05')
  })
})

// ---------------------------------------------------------------- stage rules (same cases as B-LOGIC)

describe('late and expected revenue', () => {
  it.each<[StageKey, string | null, boolean]>([
    ['proposal', '2026-12-04', true], // open and before today
    ['proposal', '2026-12-05', false], // due today
    ['proposal', '2026-12-06', false],
    ['won', '2026-11-01', false], // closed, with a past date
    ['lost', '2026-11-01', false],
    ['new', null, false], // no close date
  ])('%s closing %s is late: %s', (stage, closeDate, late) => {
    expect(isLate(stage, closeDate, TODAY)).toBe(late)
  })

  it('is value × probability', () => {
    expect(expectedRevenue(12500, 25)).toBe(3125)
    expect(expectedRevenue(999, 75)).toBeCloseTo(749.25)
    expect(expectedRevenue(5000, 0)).toBe(0)
  })
})

// ---------------------------------------------------------------- the board

let nextId = 1
function deal(stage: StageKey, fields: Partial<Deal> = {}): Deal {
  const id = fields.id ?? nextId++
  const value = fields.value ?? 1000
  const probability =
    fields.probability ??
    { new: 10, qualified: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 }[stage]
  const close_date = fields.close_date === undefined ? '2027-01-15' : fields.close_date
  return {
    id,
    name: `Deal ${id}`,
    organization_id: null,
    organization_name: null,
    contact_id: null,
    contact_name: null,
    stage,
    value,
    probability,
    close_date,
    position: id,
    furthest_stage: stage,
    is_late: isLate(stage, close_date, TODAY),
    expected_revenue: expectedRevenue(value, probability),
    ...fields,
  }
}

function makeBoard(deals: Partial<Record<StageKey, Deal[]>>): Board {
  const columns: Column[] = STAGES.map((stage) => ({
    stage,
    deals: deals[stage] ?? [],
    count: 0,
    value: 0,
    expected: 0,
  }))
  return { today: TODAY, closed_since: '2026-11-06', ...boardTotals(columns) }
}

const ids = (board: Board, stage: StageKey) =>
  board.columns.find((c) => c.stage === stage)!.deals.map((d) => d.id)
const column = (board: Board, stage: StageKey) => board.columns.find((c) => c.stage === stage)!

describe('boardTotals', () => {
  it('adds up each column, and the open deals without Won and Lost', () => {
    const board = makeBoard({
      new: [deal('new', { value: 10000 }), deal('new', { value: 5000, close_date: '2026-12-01' })],
      proposal: [deal('proposal', { value: 20000 })],
      won: [deal('won', { value: 70000, close_date: '2026-11-20' })],
      lost: [deal('lost', { value: 30000, close_date: '2026-11-21' })],
    })
    expect(column(board, 'new')).toMatchObject({ count: 2, value: 15000, expected: 1500 })
    expect(column(board, 'won')).toMatchObject({ count: 1, value: 70000, expected: 70000 })
    expect(board.totals).toEqual({ count: 3, value: 35000, expected: 11500, late: 1 })
  })
})

describe('applyMove', () => {
  const a = deal('new', { value: 10000 })
  const b = deal('new', { value: 20000 })
  const c = deal('new', { value: 30000 })
  const late = deal('qualified', { value: 4000, close_date: '2026-12-01' })
  const q = deal('qualified', { value: 8000 })
  const board = makeBoard({ new: [a, b, c], qualified: [late, q] })

  it('moves a card to another column, between its neighbours, with that stage’s probability', () => {
    const after = applyMove(
      board,
      { dealId: b.id, stage: 'qualified', beforeId: late.id, afterId: q.id },
      TODAY,
    )
    expect(ids(after, 'new')).toEqual([a.id, c.id])
    expect(ids(after, 'qualified')).toEqual([late.id, b.id, q.id])
    const moved = column(after, 'qualified').deals[1]
    expect(moved).toMatchObject({
      stage: 'qualified',
      probability: 25,
      expected_revenue: 5000,
      close_date: '2027-01-15',
    })
  })

  it('puts a card at the top, or at the bottom when it has no neighbours', () => {
    const top = applyMove(
      board,
      { dealId: c.id, stage: 'qualified', beforeId: null, afterId: late.id },
      TODAY,
    )
    expect(ids(top, 'qualified')).toEqual([c.id, late.id, q.id])
    const bottom = applyMove(
      board,
      { dealId: a.id, stage: 'qualified', beforeId: null, afterId: null },
      TODAY,
    )
    expect(ids(bottom, 'qualified')).toEqual([late.id, q.id, a.id])
  })

  it('moves a card within its own column, keeping its probability', () => {
    const after = applyMove(
      board,
      { dealId: a.id, stage: 'new', beforeId: c.id, afterId: null },
      TODAY,
    )
    expect(ids(after, 'new')).toEqual([b.id, c.id, a.id])
    expect(column(after, 'new').deals[2]).toBe(a)
    const up = applyMove(
      board,
      { dealId: c.id, stage: 'new', beforeId: a.id, afterId: b.id },
      TODAY,
    )
    expect(ids(up, 'new')).toEqual([a.id, c.id, b.id])
  })

  it('sets the close date to today on Won or Lost, so a late deal is no longer late', () => {
    const won = applyMove(
      board,
      { dealId: late.id, stage: 'won', beforeId: null, afterId: null },
      TODAY,
    )
    expect(column(won, 'won').deals[0]).toMatchObject({
      stage: 'won',
      probability: 100,
      close_date: TODAY,
      is_late: false,
      expected_revenue: 4000,
    })
    const lost = applyMove(
      board,
      { dealId: q.id, stage: 'lost', beforeId: null, afterId: null },
      TODAY,
    )
    expect(column(lost, 'lost').deals[0]).toMatchObject({
      probability: 0,
      close_date: TODAY,
      expected_revenue: 0,
    })
  })

  it('updates the column and board figures, leaving out Won and Lost', () => {
    expect(board.totals).toEqual({
      count: 5,
      value: 72000,
      expected: 1000 + 2000 + 3000 + 1000 + 2000,
      late: 1,
    })
    const after = applyMove(
      board,
      { dealId: late.id, stage: 'won', beforeId: null, afterId: null },
      TODAY,
    )
    expect(column(after, 'qualified')).toMatchObject({ count: 1, value: 8000, expected: 2000 })
    expect(column(after, 'won')).toMatchObject({ count: 1, value: 4000, expected: 4000 })
    expect(after.totals).toEqual({ count: 4, value: 68000, expected: 8000, late: 0 })
    const forward = applyMove(
      board,
      { dealId: c.id, stage: 'negotiation', beforeId: null, afterId: null },
      TODAY,
    )
    expect(forward.totals).toMatchObject({ count: 5, value: 72000, expected: 9000 - 3000 + 22500 })
  })

  it('keeps the columns it does not touch, and leaves the snapshot as it was', () => {
    const snapshot = structuredClone(board)
    const after = applyMove(
      board,
      { dealId: a.id, stage: 'qualified', beforeId: null, afterId: null },
      TODAY,
    )
    expect(column(after, 'proposal')).toBe(column(board, 'proposal'))
    expect(column(after, 'won')).toBe(column(board, 'won'))
    expect(column(after, 'new')).not.toBe(column(board, 'new'))
    // Restoring the snapshot taken before the move gives the board back exactly.
    expect(board).toEqual(snapshot)
    expect(ids(board, 'new')).toEqual([a.id, b.id, c.id])
  })

  it('applies two moves in a row, as two quick drags do', () => {
    const one = applyMove(
      board,
      { dealId: a.id, stage: 'proposal', beforeId: null, afterId: null },
      TODAY,
    )
    const two = applyMove(
      one,
      { dealId: b.id, stage: 'proposal', beforeId: a.id, afterId: null },
      TODAY,
    )
    expect(ids(two, 'proposal')).toEqual([a.id, b.id])
    expect(ids(two, 'new')).toEqual([c.id])
    expect(two.totals.count).toBe(5)
  })

  it('leaves the board alone for a deal it does not have', () => {
    expect(
      applyMove(board, { dealId: 9999, stage: 'won', beforeId: null, afterId: null }, TODAY),
    ).toBe(board)
  })
})

describe('neighbours and drops in place', () => {
  const a = deal('new')
  const b = deal('new')
  const c = deal('new')
  const board = makeBoard({ new: [a, b, c] })

  it('finds the cards above and below a drop, leaving the card itself out', () => {
    expect(neighboursAt(board, a.id, 'new', 0)).toEqual({ beforeId: null, afterId: b.id })
    expect(neighboursAt(board, a.id, 'new', 2)).toEqual({ beforeId: c.id, afterId: null })
    expect(neighboursAt(board, 9999, 'qualified', 0)).toEqual({ beforeId: null, afterId: null })
  })

  it('knows a drop where the card already is', () => {
    expect(isSamePlace(board, { dealId: b.id, stage: 'new', beforeId: a.id, afterId: c.id })).toBe(
      true,
    )
    expect(isSamePlace(board, { dealId: b.id, stage: 'new', beforeId: c.id, afterId: null })).toBe(
      false,
    )
    expect(
      isSamePlace(board, { dealId: b.id, stage: 'qualified', beforeId: null, afterId: null }),
    ).toBe(false)
  })
})

describe('shareBoard', () => {
  it('keeps unchanged deals and columns from the old board, matching deals by id', () => {
    const a = deal('new')
    const b = deal('new')
    const c = deal('new')
    const old = makeBoard({ new: [a, b, c] })
    // The server's answer after a was moved to Qualified: b and c shift up a place.
    const next = makeBoard({
      new: [{ ...b }, { ...c }],
      qualified: [{ ...a, stage: 'qualified', probability: 25 }],
    })
    const shared = shareBoard(old, next)
    expect(column(shared, 'new').deals[0]).toBe(b)
    expect(column(shared, 'new').deals[1]).toBe(c)
    expect(column(shared, 'qualified').deals[0]).not.toBe(a)
    expect(column(shared, 'proposal')).toBe(column(old, 'proposal'))
    expect(
      shareBoard(old, structuredClone(old)).columns.every((col, i) => col === old.columns[i]),
    ).toBe(true)
    expect(shareBoard(undefined, next)).toBe(next)
  })
})

// ---------------------------------------------------------------- form schemas

const errors = (result: {
  success: boolean
  error?: { issues: { path: PropertyKey[]; message: string }[] }
}) =>
  // The form shows the first message for each field.
  Object.fromEntries(
    (result.error?.issues ?? []).toReversed().map((i) => [String(i.path[0]), i.message]),
  )

describe('parsing what people type', () => {
  it('reads whole dollars', () => {
    expect(parseMoney('12500')).toBe(12500)
    expect(parseMoney('$12,500')).toBe(12500)
    expect(parseMoney(' 0 ')).toBe(0)
    expect(parseMoney('12,50')).toBeNull()
    expect(parseMoney('12.5')).toBeNull()
    expect(parseMoney('-5')).toBeNull()
    expect(parseMoney('lots')).toBeNull()
    expect(parseMoney('')).toBeNull()
  })

  it('turns a bare web address into a link, and refuses what is not one', () => {
    expect(normalizeWebsite('acme.com')).toBe('https://acme.com')
    expect(normalizeWebsite('http://acme.co.uk/about')).toBe('http://acme.co.uk/about')
    expect(normalizeWebsite('acme')).toBeNull()
    expect(normalizeWebsite('not a site')).toBeNull()
    expect(normalizeWebsite('')).toBeNull()
  })
})

describe('organization form', () => {
  const blank = { name: '', website: '', industry: '', notes: '' }

  it('needs a name, and nothing else', () => {
    expect(errors(organizationSchema.safeParse(blank))).toEqual({ name: 'Enter a name' })
    expect(errors(organizationSchema.safeParse({ ...blank, name: '   ' }))).toEqual({
      name: 'Enter a name',
    })
    expect(organizationSchema.safeParse({ ...blank, name: 'Acme' }).success).toBe(true)
  })

  it('refuses a bad website and text that is too long', () => {
    expect(
      errors(organizationSchema.safeParse({ ...blank, name: 'Acme', website: 'acme' })),
    ).toEqual({ website: 'Enter a web address like acme.com' })
    expect(errors(organizationSchema.safeParse({ ...blank, name: 'x'.repeat(201) }))).toEqual({
      name: 'Keep it to 200 characters or fewer',
    })
    expect(
      errors(organizationSchema.safeParse({ ...blank, name: 'Acme', notes: 'x'.repeat(5001) })),
    ).toEqual({ notes: 'Keep it to 5,000 characters or fewer' })
  })

  it('sends blanks as null and the website as a link', () => {
    expect(organizationBody({ ...blank, name: ' Acme ', website: 'acme.com' })).toEqual({
      name: 'Acme',
      website: 'https://acme.com',
      industry: null,
      notes: null,
    })
  })
})

describe('contact form', () => {
  const blank = {
    name: '',
    email: '',
    phone: '',
    job_title: '',
    organization_id: '',
    status: 'lead' as const,
  }

  it('needs a name and a status', () => {
    expect(errors(contactSchema.safeParse(blank))).toEqual({ name: 'Enter a name' })
    expect(errors(contactSchema.safeParse({ ...blank, name: 'Ana', status: '' }))).toEqual({
      status: 'Choose a status',
    })
  })

  it('refuses a bad email', () => {
    for (const email of ['ana', 'ana@', 'ana@acme', 'ana @acme.com']) {
      expect(errors(contactSchema.safeParse({ ...blank, name: 'Ana', email }))).toEqual({
        email: 'Enter an email like name@company.com',
      })
    }
    expect(
      contactSchema.safeParse({ ...blank, name: 'Ana', email: 'ana.lima@acme.co.uk' }).success,
    ).toBe(true)
  })

  it('sends the organization as a number, or null', () => {
    expect(contactBody({ ...blank, name: 'Ana', organization_id: '7' })).toMatchObject({
      organization_id: 7,
      email: null,
    })
    expect(contactBody({ ...blank, name: 'Ana' }).organization_id).toBeNull()
  })
})

describe('deal form', () => {
  const blank = {
    name: '',
    organization_id: '',
    contact_id: '',
    stage: 'new' as const,
    value: '',
    probability: '',
    close_date: '',
  }

  it('needs a name, a stage and a value', () => {
    expect(errors(dealSchema.safeParse(blank))).toEqual({
      name: 'Enter a name',
      value: 'Enter a value',
    })
    expect(
      errors(dealSchema.safeParse({ ...blank, name: 'Renewal', value: '10', stage: '' })),
    ).toEqual({ stage: 'Choose a stage' })
  })

  it('refuses values that are not whole dollars, or too big', () => {
    for (const value of ['12.50', '-1', 'ten']) {
      expect(errors(dealSchema.safeParse({ ...blank, name: 'Renewal', value }))).toEqual({
        value: 'Enter a whole number of dollars, 0 or more',
      })
    }
    expect(
      errors(dealSchema.safeParse({ ...blank, name: 'Renewal', value: '1000000000' })),
    ).toEqual({ value: 'Enter a value under $1,000,000,000' })
  })

  it('takes a probability from 0 to 100, or none', () => {
    for (const probability of ['101', '-5', '2.5', 'high']) {
      expect(
        errors(dealSchema.safeParse({ ...blank, name: 'Renewal', value: '10', probability })),
      ).toEqual({ probability: 'Enter a whole number from 0 to 100' })
    }
    for (const probability of ['', '0', '100']) {
      expect(
        dealSchema.safeParse({ ...blank, name: 'Renewal', value: '10', probability }).success,
      ).toBe(true)
    }
  })

  it('sends numbers, and null for blanks', () => {
    expect(
      dealBody({ ...blank, name: 'Renewal', value: '$12,500', probability: '', contact_id: '3' }),
    ).toEqual({
      name: 'Renewal',
      organization_id: null,
      contact_id: 3,
      stage: 'new',
      value: 12500,
      probability: null,
      close_date: null,
    })
  })
})

describe('activity form', () => {
  const blank = {
    kind: 'note' as const,
    description: '',
    occurred_at: '2026-12-05T10:42',
    follow_up_date: '',
    done: false,
    deal_id: '',
  }

  it('needs a type, a description and a time', () => {
    expect(errors(activitySchema.safeParse(blank))).toEqual({ description: 'Enter a description' })
    expect(
      errors(
        activitySchema.safeParse({ ...blank, description: 'Called', kind: '', occurred_at: '' }),
      ),
    ).toEqual({
      kind: 'Choose a type',
      occurred_at: 'Enter a date and time',
    })
    expect(errors(activitySchema.safeParse({ ...blank, description: 'x'.repeat(5001) }))).toEqual({
      description: 'Keep it to 5,000 characters or fewer',
    })
  })

  it('is done only with a follow-up date, and links to the deal chosen', () => {
    const link = { contact_id: 4, deal_id: null }
    expect(activityBody({ ...blank, description: 'Called', done: true }, link)).toMatchObject({
      done: false,
      follow_up_date: null,
      contact_id: 4,
      deal_id: null,
    })
    expect(
      activityBody(
        { ...blank, description: 'Called', done: true, follow_up_date: '2026-12-08', deal_id: '9' },
        link,
      ),
    ).toMatchObject({ done: true, deal_id: 9 })
    expect(
      activityBody({ ...blank, description: 'Called' }, { contact_id: null, deal_id: 5 }),
    ).toMatchObject({ deal_id: 5 })
    // On a contact's page the Deal field decides: "No deal" unlinks the deal it had.
    expect(
      activityBody({ ...blank, description: 'Called' }, { contact_id: 4, deal_id: 5 }, true),
    ).toMatchObject({ contact_id: 4, deal_id: null })
  })
})
