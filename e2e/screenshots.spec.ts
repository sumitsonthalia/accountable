/**
 * E-SHOTS: the dashboard and the pipeline at 1600px, with the real fonts, saved to
 * e2e/screenshots/ to compare by eye with docs/mockups/d-final-*.png; and both again in light
 * and dark mode. The dark mode change kept a copy of those four in docs/changes/dark-mode/.
 */

import path from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

test.use({ realFonts: true, viewport: { width: 1600, height: 1000 } })

const folder = path.join(__dirname, 'screenshots')

async function showDashboard(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Sales at a glance' })).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await expect(page.locator('.recharts-surface')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
}

async function showPipeline(page: Page) {
  await page.goto('/pipeline')
  await expect(page.locator('[data-deal-id]').first()).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
}

test('the dashboard, as in mockup D', async ({ page }) => {
  await showDashboard(page)
  await page.screenshot({ path: path.join(folder, 'dashboard.png'), fullPage: true })
})

test('the pipeline, as in mockup D', async ({ page }) => {
  await showPipeline(page)
  await page.screenshot({ path: path.join(folder, 'pipeline.png'), fullPage: true })
})

for (const mode of ['light', 'dark'] as const) {
  test(`the dashboard and the pipeline in ${mode} mode`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem('accountable-theme', theme), mode)
    await showDashboard(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    await page.screenshot({
      path: path.join(folder, `dashboard-${mode}.png`),
      fullPage: true,
    })
    await showPipeline(page)
    await page.screenshot({
      path: path.join(folder, `pipeline-${mode}.png`),
      fullPage: true,
    })
  })
}
