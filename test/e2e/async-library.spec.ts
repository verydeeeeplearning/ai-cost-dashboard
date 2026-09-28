import { resolve } from 'node:path'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { expect, test } from '@playwright/test'
import { syntheticScenario } from '../support/application'
import { savedEntry } from '../support/presentation'

let fixtureHtml: string
test.beforeAll(async () => {
  const bundle = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    resolve: { alias: { '@': resolve('src') } },
    build: {
      write: false,
      lib: {
        entry: resolve('test/support/scenario-library-fixture.tsx'),
        name: 'LibraryFixture',
        formats: ['iife'],
      },
    },
  })
  const outputs = (Array.isArray(bundle) ? bundle : [bundle]).flatMap((item) =>
    'output' in item ? item.output : [],
  )
  const script = outputs
    .filter((item) => item.type === 'chunk')
    .map((item) => item.code)
    .join('\n')
  const css = outputs
    .flatMap((item) =>
      item.type === 'asset' && item.fileName.endsWith('.css') ? [item.source] : [],
    )
    .join('\n')
  const initial = savedEntry(
    'current',
    '현재 입력',
    '2026-09-28T00:00:00Z',
    syntheticScenario({
      periods: [
        { periodId: 'Y1', employees: '9000' },
        { periodId: 'Y2', employees: '2000' },
      ],
    }),
  )
  const saved = savedEntry('stored', '서버 저장안', '2026-09-28T00:00:00Z')
  fixtureHtml = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>window.fixture=${JSON.stringify({ initial, library: { entries: [saved], corruptCount: 0 } })};${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
})

test('서버 저장소의 불러오기 중 창을 닫으면, 늦은 결과가 현재 입력을 바꾸지 않는다', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/__test/library', (route) =>
    route.fulfill({ contentType: 'text/html;charset=utf-8', body: fixtureHtml }),
  )
  let release: () => void = () => undefined
  const gate = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/__test/scenarios/stored', async (route) => {
    await gate
    await route.fulfill({ json: savedEntry('stored', '서버 저장안', '2026-09-28T00:00:00Z') })
  })
  await page.goto('/__test/library')
  await expect.poll(() => errors).toEqual([])
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 })
  const request = page.waitForRequest('**/__test/scenarios/stored')
  await page.getByRole('button', { name: '불러오기' }).click()
  await request
  await page.getByRole('button', { name: '닫기' }).click()
  release()
  await expect(page.locator('html')).toHaveAttribute('data-load-completed', 'true')
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.getByLabel('현재 직원 수')).toHaveText('9000')
  await expect(page.getByRole('dialog')).toBeHidden()
})
