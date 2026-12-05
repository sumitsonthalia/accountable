/** F-PEOPLE: how a person shows (people.ts). */

import { describe, expect, it } from 'vitest'
import { initials, personLabel } from './people'

describe('personLabel', () => {
  it('shows the name with the email', () => {
    expect(personLabel({ id: '1', name: 'Dana Lee', email: 'dana@acme.com' })).toBe(
      'Dana Lee (dana@acme.com)',
    )
  })

  it('shows the email once when the name is the email', () => {
    expect(personLabel({ id: '1', name: 'Sam@Acme.com', email: 'sam@acme.com' })).toBe(
      'sam@acme.com',
    )
    expect(personLabel({ id: '1', name: ' ', email: 'sam@acme.com' })).toBe('sam@acme.com')
  })

  it('shows System for no one', () => {
    expect(personLabel(null)).toBe('System')
    expect(personLabel(undefined)).toBe('System')
  })
})

describe('initials', () => {
  it.each([
    ['Dana Lee', 'DL'],
    ['dana lee smith', 'DL'],
    ['Cher', 'C'],
    ['sam@acme.com', 'S'],
    ['  Émile  Zola ', 'ÉZ'],
    ['', '?'],
  ])('%j gives %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
