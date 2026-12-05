/**
 * The theme (R-SHELL-7, R-SHELL-8): Light, Dark or System, chosen in the user menu. The mode the
 * page shows lives on `<html data-theme>`, which the colour tokens in styles.css follow. The
 * choice is kept in localStorage. index.html's script sets the mode before the first paint, so a
 * reload never flashes the wrong one. System follows the device's setting, and changes with it.
 */

import { useSyncExternalStore } from 'react'

export type Mode = 'light' | 'dark'
export type ThemeChoice = Mode | 'system'

/** The localStorage key; index.html's script reads the same one. */
export const THEME_KEY = 'accountable-theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** The stored choice: a missing or unknown value is light. */
export function readStoredTheme(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'dark' || stored === 'system' ? stored : 'light'
  } catch {
    return 'light' // the browser won't let us read it
  }
}

/** The device's own setting. */
export function deviceMode(): Mode {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
    ? 'dark'
    : 'light'
}

/** The mode a choice shows now. */
export const modeFor = (choice: ThemeChoice): Mode => (choice === 'system' ? deviceMode() : choice)

const listeners = new Set<() => void>()
let choice: ThemeChoice = readStoredTheme()
let stopFollowing: (() => void) | null = null

/** The mode the page is in now. */
export const currentTheme = (): Mode =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

/** The choice in force now. */
export const currentChoice = (): ThemeChoice => choice

function follow(next: ThemeChoice) {
  stopFollowing?.()
  stopFollowing = null
  if (next !== 'system' || typeof window.matchMedia !== 'function') return
  const media = window.matchMedia(DARK_QUERY)
  const onChange = () => {
    document.documentElement.dataset.theme = deviceMode()
    listeners.forEach((listener) => listener())
  }
  media.addEventListener('change', onChange)
  stopFollowing = () => media.removeEventListener('change', onChange)
}

/** Puts the page in a choice's mode, following the device for System, without storing it. */
export function applyTheme(next: ThemeChoice) {
  choice = next
  document.documentElement.dataset.theme = modeFor(next)
  follow(next)
  listeners.forEach((listener) => listener())
}

/**
 * Switches the whole app to a choice and remembers it. If the browser won't store it, the page
 * keeps it until it's closed.
 */
export function setTheme(next: ThemeChoice) {
  applyTheme(next)
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    // Not stored; the page itself still holds the choice.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The mode on screen, redrawing the component when it changes. */
export const useTheme = (): Mode => useSyncExternalStore(subscribe, currentTheme)

/** The choice (Light, Dark or System), redrawing the component when it changes. */
export const useThemeChoice = (): ThemeChoice => useSyncExternalStore(subscribe, currentChoice)
