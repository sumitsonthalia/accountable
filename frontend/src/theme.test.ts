/** F-THEME: Light, Dark or System, kept in localStorage (R-SHELL-7, R-SHELL-8). */

import { act, renderHook } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  THEME_KEY,
  applyTheme,
  currentChoice,
  currentTheme,
  modeFor,
  readStoredTheme,
  setTheme,
  useTheme,
  useThemeChoice,
} from './theme'

/** A stand-in for the device's dark mode setting, which a test can change. */
function device(dark: boolean) {
  const listeners = new Set<() => void>()
  const media = {
    get matches() {
      return dark
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }
  vi.stubGlobal('matchMedia', () => media)
  return {
    set(next: boolean) {
      dark = next
      listeners.forEach((listener) => listener())
    },
    listeners,
  }
}

const html = document.documentElement

afterEach(() => {
  applyTheme('light')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  delete html.dataset.theme
})

describe('the stored choice', () => {
  it('is light when nothing is stored, and the page starts light', () => {
    expect(readStoredTheme()).toBe('light')
    expect(currentTheme()).toBe('light')
    expect(html).not.toHaveAttribute('data-theme', 'dark')
  })

  it('is dark when dark is stored', () => {
    localStorage.setItem(THEME_KEY, 'dark')
    expect(readStoredTheme()).toBe('dark')
  })

  it('is system when system is stored', () => {
    localStorage.setItem(THEME_KEY, 'system')
    expect(readStoredTheme()).toBe('system')
  })

  it.each(['blue', 'DARK', 'System', '', 'light'])('is light when %j is stored', (value) => {
    localStorage.setItem(THEME_KEY, value)
    expect(readStoredTheme()).toBe('light')
  })
})

describe('switching', () => {
  it('sets the page and stores the choice, both ways', () => {
    setTheme('dark')
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    expect(currentTheme()).toBe('dark')

    setTheme('light')
    expect(html).not.toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(currentTheme()).toBe('light')
  })

  it("applies a mode without storing it, as the app's start does", () => {
    applyTheme('dark')
    expect(currentTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
  })

  it("still works, until the page closes, when the browser won't store it", () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    expect(readStoredTheme()).toBe('light')
    expect(() => setTheme('dark')).not.toThrow()
    expect(currentTheme()).toBe('dark')
    setTheme('light')
    expect(currentTheme()).toBe('light')
  })
})

describe('useTheme', () => {
  it('gives the current mode, and redraws when it changes', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current).toBe('light')
    act(() => setTheme('dark'))
    expect(result.current).toBe('dark')
    act(() => setTheme('light'))
    expect(result.current).toBe('light')
  })
})

describe('System (R-SHELL-7)', () => {
  it("shows the device's setting", () => {
    device(true)
    setTheme('system')
    expect(currentTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('system')
    expect(currentChoice()).toBe('system')
  })

  it('follows the device when its setting changes, without a reload', () => {
    const media = device(false)
    const { result } = renderHook(() => [useTheme(), useThemeChoice()])
    act(() => setTheme('system'))
    expect(result.current).toEqual(['light', 'system'])
    act(() => media.set(true))
    expect(result.current).toEqual(['dark', 'system'])
    expect(html).toHaveAttribute('data-theme', 'dark')
    act(() => media.set(false))
    expect(result.current).toEqual(['light', 'system'])
  })

  it('stops following the device once Light or Dark is chosen', () => {
    const media = device(false)
    setTheme('system')
    expect(media.listeners.size).toBe(1)
    setTheme('dark')
    expect(media.listeners.size).toBe(0)
    media.set(false)
    expect(currentTheme()).toBe('dark')
  })

  it('is light where the browser has no device setting', () => {
    vi.stubGlobal('matchMedia', undefined)
    setTheme('system')
    expect(currentTheme()).toBe('light')
  })
})

describe("index.html's script, before the first paint", () => {
  const page = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]

  it.each([
    [null, false],
    [null, true],
    ['light', true],
    ['dark', false],
    ['system', false],
    ['system', true],
    ['blue', true],
  ])('agrees with theme.ts when %j is stored and the device is dark: %s', (stored, dark) => {
    device(dark)
    if (stored !== null) localStorage.setItem(THEME_KEY, stored)
    delete html.dataset.theme
    new Function(script)()
    const painted = html.dataset.theme === 'dark' ? 'dark' : 'light'
    expect(painted).toBe(modeFor(readStoredTheme()))
  })
})
