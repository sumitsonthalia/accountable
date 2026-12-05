/** Signs in once through the sign-in screen, as Dana Lee, and keeps the browser's storage
 * (the session in localStorage) for the other tests. */

import { test as setup } from '@playwright/test'
import { STORAGE_STATE } from './playwright.config'
import { DANA, PASSWORD } from './fixtures'

setup('sign in', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Email').fill(DANA.email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Account menu, Dana Lee' }).waitFor()
  await page.context().storageState({ path: STORAGE_STATE })
})
