import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

/** Every test starts signed in as Dana Lee, with a session that won't need renewing. */
export const TEST_SESSION = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  expires_at: 4_102_444_800, // 2100
  user: {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'dana@acme.com',
    user_metadata: { display_name: 'Dana Lee' },
  },
}

const signIn = () => localStorage.setItem('accountable-session', JSON.stringify(TEST_SESSION))
signIn() // before any test file imports auth.ts, which reads it once
beforeEach(signIn)

afterEach(() => cleanup())

// jsdom lacks a few browser features that Radix and cmdk use.
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
}
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
