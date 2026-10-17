import { test, expect, type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

test.setTimeout(300_000)
test('공개 화면 6개와 새 관리 화면·창을 해상도 5개에서 확인한다', async ({
  page,
  browser,
  baseURL,
}) => {
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2b-7-final')
  await mkdir(directory, { recursive: true })
  const capture = async (target: Page, name: string) => {
    for (const [width, height] of [
      [2560, 1440],
      [1920, 1080],
      [1536, 864],
      [1440, 900],
      [390, 844],
    ]) {
      await target.setViewportSize({ width: width!, height: height! })
      await target.evaluate(async () => {
        await document.fonts.ready
      })
      await target.screenshot({
        path: resolve(directory, `${name}-${width}x${height}.png`),
        fullPage: true,
      })
      expect(
        await target.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
        name,
      ).toBeLessThanOrEqual(0)
    }
  }
  const anonymous = await browser.newContext({ baseURL, locale: 'ko-KR' }),
    visitor = await anonymous.newPage()
  try {
    await visitor.goto('/')
    await expect(visitor.getByRole('heading', { name: '검토할 안을 선택한다' })).toBeVisible()
    await expect(visitor.getByRole('group', { name: '필요 예산', exact: true })).toHaveCount(0)
    await capture(visitor, 'review-home')
    for (const [name, path] of [
      ['summary', '/'],
      ['mix', '/mix'],
      ['crossover', '/crossover'],
      ['experiments', '/experiments'],
      ['catalog', '/catalog'],
      ['report', '/report'],
      ['privacy', '/privacy'],
    ]) {
      await visitor.goto(path === '/privacy' ? path : `${path}?example=1`)
      await visitor.waitForFunction(
        () =>
          Boolean(document.querySelector('main')) &&
          !document.querySelector('main [aria-busy="true"]') &&
          !/불러오는 중|계산하는 중/.test(document.querySelector('main')?.textContent ?? ''),
      )
      await capture(visitor, name!)
    }
    await setupClerkTestingToken({ page: visitor })
    await visitor.goto('/sign-in')
    await expect(visitor.getByRole('button', { name: /Google/ })).toBeVisible()
    await capture(visitor, 'sign-in')

    await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
    const userId = stringField(
        record((await platformRequest(page, 'GET', '/api/me')).body).user,
        'id',
      ),
      organizationId = randomUUID()
    const database = new Client({
      connectionString: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable',
    })
    await database.connect()
    try {
      await database.query(
        "insert into organizations (id,name,kind,created_by) values ($1,'최종 화면 확인 조직','team',$2)",
        [organizationId, userId],
      )
      await database.query(
        "insert into memberships (organization_id,user_id,roles,status) values ($1,$2,array['admin'],'active')",
        [organizationId, userId],
      )
      await database.query(
        'insert into organization_usage (organization_id,revision_count,stored_bytes) values ($1,0,0)',
        [organizationId],
      )
    } finally {
      await database.end()
    }
    const project = await platformRequest(page, 'POST', '/api/projects', {
      organizationId,
      name: '최종 화면 확인 프로젝트',
      defaultCurrency: 'USD',
    })
    expect(project.status).toBe(201)
    const projectId = stringField(project.body, 'id'),
      input = PARITY_SCENARIOS[0]![1]
    const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: '최종 화면 확인 시나리오',
      input,
    })
    expect(saved.status).toBe(201)
    const scenarioId = stringField(record(saved.body).scenario, 'id'),
      revisionId = stringField(record(saved.body).revision, 'id'),
      runId = stringField(record(saved.body).run, 'id')
    expect(
      (
        await platformRequest(page, 'POST', `/api/projects/${projectId}/budget-baselines`, {
          runId,
          reason: '최종 화면 확인',
          expectedCurrentBaselineId: null,
        })
      ).status,
    ).toBe(201)
    expect(
      (
        await platformRequest(page, 'POST', `/api/scenario-revisions/${revisionId}/public-links`, {
          acknowledged: true,
        })
      ).status,
    ).toBe(201)
    await page.evaluate(
      (id) => localStorage.setItem('ai-cost-dashboard:current-organization', id),
      organizationId,
    )
    await page.goto('/account')
    await expect(page.getByRole('table', { name: '소속 조직' })).toBeVisible()
    await capture(page, 'account')
    await page.goto('/settings/organization')
    await expect(page.getByRole('table', { name: '구성원' })).toBeVisible()
    for (const [name, label] of [
      ['members', '구성원'],
      ['invitations', '초대'],
      ['links', '공개 링크'],
      ['failures', '계산 실패'],
      ['information', '조직 정보'],
    ]) {
      await page.getByRole('tab', { name: label!, exact: true }).click()
      await expect(page.getByRole('tabpanel')).toBeVisible()
      await capture(page, `organization-${name}`)
    }
    await page.goto('/settings/audit')
    await expect(page.getByRole('table', { name: '감사 기록' })).toBeVisible()
    await capture(page, 'audit')
    await page.goto(`/projects/${projectId}/scenarios/${scenarioId}`)
    await expect(page.getByRole('table', { name: '개정 이력' })).toBeVisible()
    for (const [name, label] of [
      ['changes', '입력 변경'],
      ['assumptions', '가정'],
      ['calculation', '계산 기록'],
      ['links', '공개 링크'],
    ]) {
      await page.getByRole('tab', { name: label!, exact: true }).click()
      await expect(page.getByRole('tabpanel')).toBeVisible()
      await capture(page, `scenario-${name}`)
    }
    await page.getByRole('button', { name: '공개 링크 발급' }).click()
    await expect(page.getByRole('checkbox', { name: '공개 범위를 확인했다' })).toBeVisible()
    await capture(page, 'public-link-issue')
    await page.getByRole('button', { name: '닫기', exact: true }).click()
    await page.evaluate(
      (scenario) =>
        localStorage.setItem(
          'ai-cost-dashboard:scenario:final-capture',
          JSON.stringify({
            id: 'final-capture',
            name: '브라우저의 최종 확인안',
            savedAt: '2026-09-28T00:00:00.000Z',
            scenario,
          }),
        ),
      input,
    )
    await page.goto(`/projects/${projectId}`)
    await page.getByRole('button', { name: '브라우저 시나리오 가져오기' }).click()
    await expect(page.getByRole('dialog', { name: '브라우저 시나리오 가져오기' })).toBeVisible()
    await expect(page.getByRole('table', { name: '브라우저 가져오기 항목' })).toBeVisible()
    await capture(page, 'browser-import')
  } finally {
    await anonymous.close()
  }
})
