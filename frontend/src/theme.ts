/**
 * Light or dark mode (R-SHELL-7, R-SHELL-8). The mode lives on `<html data-theme>`, which the
 * colour tokens in styles.css follow, and is kept in localStorage. index.html's script sets it
 * before the first paint, so a reload in dark mode never flashes light.
 */

import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

/** The localStorage key; index.html's script reads the same one. */
export const THEME_KEY = 'accountable-theme'

/** The stored choice: dark only when it says so, so a missing or unknown value is light. */
export function readStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light' // the browser won't let us read it
  }
}

const listeners = new Set<() => void>()

/** The mode the page is in now. */
export const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

/** Puts the page in a mode, without storing it. */
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  listeners.forEach((listener) => listener())
}

/**
 * Switches the whole app to a mode and remembers it. If the browser won't store it, the page
 * keeps the mode until it's closed.
 */
export function setTheme(theme: Theme) {
  applyTheme(theme)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Not stored; the page itself still holds the mode.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The current mode, redrawing the component when it changes. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme)
