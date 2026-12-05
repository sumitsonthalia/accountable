/** F-THEME: light or dark mode, kept in localStorage (R-SHELL-7, R-SHELL-8). */

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { THEME_KEY, applyTheme, currentTheme, readStoredTheme, setTheme, useTheme } from './theme'

const html = document.documentElement

afterEach(() => {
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

  it.each(['blue', 'DARK', '', 'light'])('is light when %j is stored', (value) => {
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
