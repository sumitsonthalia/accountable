/** How a person shows on screen: who added a record (R-AUTH-8) and the menu's initials (R-AUTH-7). */

export interface Person {
  id: string
  name: string
  email: string
}

/** "Dana Lee (dana@acme.com)"; the email once when the name is the email; "System" for no one. */
export function personLabel(person: Person | null | undefined): string {
  if (!person) return 'System'
  const name = person.name.trim()
  if (!name || name.toLowerCase() === person.email.toLowerCase()) return person.email
  return `${name} (${person.email})`
}

/** "DL" for Dana Lee; the email's first letter when the name is an email (or missing). */
export function initials(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  if (trimmed.includes('@')) return trimmed[0].toUpperCase()
  const words = trimmed.split(/\s+/)
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('')
}
