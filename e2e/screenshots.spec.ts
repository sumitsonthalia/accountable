/**
 * E-SHOTS: the dashboard and the pipeline at 1600px, with the real fonts, saved to
 * e2e/screenshots/ to compare by eye with docs/mockups/d-final-*.png.
 */

import path from 'node:path'
import { expect, test } from './fixtures'

test.use({ realFonts: true, viewport: { width: 1600, height: 1000 } })

const folder = path.join(__dirname, 'screenshots')

test('the dashboard, as in mockup D', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Sales at a glance' })).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('.recharts-surface')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(folder, 'dashboard.png'), fullPage: true })
})

test('the pipeline, as in mockup D', async ({ page }) => {
  await page.goto('/pipeline')
  await expect(page.locator('[data-deal-id]').first()).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(folder, 'pipeline.png'), fullPage: true })
})
