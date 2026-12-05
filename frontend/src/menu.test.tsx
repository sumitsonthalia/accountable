/** F-MENU: the user menu (R-SHELL-9): initials, the theme and signing out. */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip } from 'radix-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSession, setSession } from './auth'
import { UserMenu } from './menu'
import { setTheme } from './theme'
import { TEST_SESSION } from './test-setup'

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ supabase_url: 'x', supabase_publishable_key: 'k' })),
    ),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  setSession(TEST_SESSION)
  setTheme('light')
  localStorage.clear()
})

function setup() {
  render(
    <Tooltip.Provider>
      <UserMenu />
    </Tooltip.Provider>,
  )
  return screen.getByRole('button', { name: 'Account menu, Dana Lee' })
}

describe('the user menu', () => {
  it('shows the initials, named with the person', () => {
    const button = setup()
    expect(button).toHaveTextContent('DL')
  })

  it('has the name, email, three theme choices with the current one checked, and Sign out', async () => {
    await userEvent.click(setup())
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByText('Dana Lee')).toBeInTheDocument()
    expect(within(menu).getByText('dana@acme.com')).toBeInTheDocument()
    expect(within(menu).getByText('Theme')).toBeInTheDocument()
    const choices = within(menu).getAllByRole('menuitemradio')
    expect(choices.map((c) => c.textContent)).toEqual(['Light', 'Dark', 'System'])
    expect(within(menu).getByRole('menuitemradio', { name: 'Light' })).toBeChecked()
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('switches the theme and remembers it', async () => {
    await userEvent.click(setup())
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem('accountable-theme')).toBe('dark')
    await userEvent.click(screen.getByRole('button', { name: 'Account menu, Dana Lee' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Dark' })).toBeChecked()
  })

  it('works by keyboard, and Escape gives focus back to the button', async () => {
    const button = setup()
    button.focus()
    await userEvent.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    expect(menu).toBeInTheDocument()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(localStorage.getItem('accountable-theme')).toBe('system')
    button.focus()
    await userEvent.keyboard('{ArrowDown}')
    await screen.findByRole('menu')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('signs out', async () => {
    await userEvent.click(setup())
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }))
    expect(getSession()).toBeNull()
  })

  it('shows one email when the name is the email', async () => {
    setSession({ ...TEST_SESSION, user: { ...TEST_SESSION.user, user_metadata: {} } })
    render(
      <Tooltip.Provider>
        <UserMenu />
      </Tooltip.Provider>,
    )
    const button = screen.getByRole('button', { name: 'Account menu, dana@acme.com' })
    expect(button).toHaveTextContent('D')
    await userEvent.click(button)
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByText('dana@acme.com')).toHaveLength(1)
  })

  it('shows nothing when signed out', () => {
    setSession(null)
    const { container } = render(
      <Tooltip.Provider>
        <UserMenu />
      </Tooltip.Provider>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
