import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type {
  WorkloadBindingFields,
  WorkloadBindingView,
  WorkloadRegistrationView,
} from '@/application/enterprise/dtos/workload-mapping'
import type { WorkloadServerSource } from '@/infrastructure/api-client/enterprise-workload-mapping-api-client'
import type {
  LegacyPlanLedgerDraft,
  LegacyPlanLedgerPreview,
} from '@/infrastructure/api-client/enterprise-legacy-plan-ledger-api-client'
import type {
  TcaServerLedger,
  TcaServerLedgerDraft,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
const headers = {
  Authorization: 'Bearer synthetic-session',
  Origin: enterpriseUiOrigin(3193, 'localhost'),
  'x-ui-next-http': '1',
}
const out = resolve(enterpriseUiOutputRoot('.data/canonical-not-enabled'))
test.skip(
  process.env.ENTERPRISE_UI_NEXT_HTTP !== 'true',
  '격리 Next·합성 SQL 전용 설정에서 실행합니다.',
)
async function get(request: APIRequestContext, path: string) {
  const r = await request.get(path, { headers })
  expect(r.status(), await r.text()).toBe(200)
  return r.json()
}
async function post(request: APIRequestContext, path: string, data: unknown, status: number) {
  const r = await request.post(path, {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data,
  })
  expect(r.status(), await r.text()).toBe(status)
  return r.json()
}
test('canonical service bridge: 실제 고정 업무 매핑·별도 채택/TC·원천 drawer·재방문', async ({
  page,
  request,
}) => {
  // 같은 DB에 저장한 독립 서비스와 등록 작업량의 기간·단위·모집단을 사용합니다.
  const mappingFixture = (await get(request, '/__ui-fixture/canonical-mapping')) as Pick<
    WorkloadBindingFields['allocations'][number],
    'serviceId' | 'serviceRevisionId'
  > &
    Pick<WorkloadBindingFields, 'evidence'>
  await mkdir(out, { recursive: true })
  const b = (await get(request, '/__ui-fixture/bootstrap')) as ServerWorkspaceBootstrap & {
    initialRunId: string
  }
  const seed = (await get(request, '/__ui-fixture/legacy-seed')) as LegacyPlanLedgerDraft
  const old = (await get(
    request,
    `${base}/tca-evaluations/${b.initialRunId}?dataMode=demo`,
  )) as TcaEvaluationView
  const project = (await post(
    request,
    `${base}/legacy-plan-ledgers/preview`,
    { dataMode: 'demo', ...seed },
    200,
  )) as LegacyPlanLedgerPreview
  const source = (await get(
    request,
    `${base}/projects/${b.projectId}/scenario-revisions/${b.scenarioRevisionId}/workload-source?dataMode=demo`,
  )) as WorkloadServerSource
  expect(source.registeredWorkloads.length).toBeGreaterThan(0)
  const target = {
    type: 'service' as const,
    serviceId: mappingFixture.serviceId,
    serviceRevisionId: mappingFixture.serviceRevisionId,
  }
  const bindings: WorkloadBindingView[] = []
  let period = b.ledgerDraft.boundary.period
  for (const workload of source.registeredWorkloads) {
    const registered = (await get(
      request,
      `${base}/project-workloads/${workload.projectWorkloadId}?dataMode=demo&scenarioRevisionId=${b.scenarioRevisionId}`,
    )) as WorkloadRegistrationView
    period = registered.quantity.period
    const fields: WorkloadBindingFields = {
      projectId: b.projectId,
      projectWorkloadId: workload.projectWorkloadId,
      scenarioRevisionId: b.scenarioRevisionId,
      allocations: [
        {
          serviceId: target.serviceId,
          serviceRevisionId: target.serviceRevisionId,
          quantity: registered.quantity.value,
          share: '1',
        },
      ],
      unallocatedQuantity: '0',
      unallocatedShare: '0',
      splitPolicyRevisionId: null,
      evidence: mappingFixture.evidence,
    }
    bindings.push(
      (await post(
        request,
        `${base}/workload-bindings`,
        { dataMode: 'demo', fields },
        201,
      )) as WorkloadBindingView,
    )
  }
  const boundaryDraft: TcaServerLedgerDraft = {
    boundary: {
      ...b.ledgerDraft.boundary,
      target,
      period,
      reportingCurrency: project.projection.calculationCurrency,
      expectedInputs: [],
    },
    lines: [],
  }
  const boundary = (await post(
    request,
    `${base}/tca-ledgers`,
    { dataMode: 'demo', ...boundaryDraft },
    201,
  )) as TcaServerLedger
  const draft: LegacyPlanLedgerDraft = {
    ...seed,
    boundaryRevisionId: boundary.boundary.id,
    serviceBindingRevisionIds: bindings.map((x) => x.revision.id),
    periods: seed.periods.map((p) => ({ ...p, servicePeriod: period })),
  }
  const before = await get(request, '/__ui-fixture/legacy-stats')
  await page.goto('/enterprise/synthetic-server/screens/economics')
  const panel = page.getByRole('region', { name: '공급 후보 고정 계획 원장 채택' })
  await panel.getByLabel('채택 원천 run ID').fill(draft.sourceRunId)
  await panel.getByLabel('채택 원장 경계 ID').fill(draft.boundaryRevisionId)
  await panel
    .getByLabel('서비스 반영에 사용할 고정 업무 매핑 개정')
    .fill(draft.serviceBindingRevisionIds!.join(','))
  await panel.getByLabel('명시적 기간 연결 JSON').fill(JSON.stringify(draft.periods))
  await panel.getByLabel('채택 기간 ID · 쉼표 구분').fill(draft.periodIds.join(','))
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/legacy-plan-ledgers/preview') && r.request().method() === 'POST',
  )
  await panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }).click()
  const previewResponse = await response
  expect(previewResponse.status(), await previewResponse.text()).toBe(200)
  const preview = (await previewResponse.json()) as LegacyPlanLedgerPreview
  await expect(panel.getByTestId('legacy-adoption-preview')).toBeVisible()
  expect(preview.lines.length).toBeGreaterThan(0)
  for (const line of preview.lines) {
    expect(line.tags).toContain('legacy-service-bindings/1')
    expect(line.tags).toContain('legacy-service-share/1')
    expect(
      line.tags.some((t) =>
        bindings.some(
          (x) => t === `legacy-service-binding/${x.revision.id}/${x.revision.payloadHash}`,
        ),
      ),
    ).toBe(true)
  }
  expect(await get(request, '/__ui-fixture/legacy-stats')).toEqual(before)
  await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  await page.getByRole('button', { name: '채택 확인 취소', exact: true }).click()
  expect(await get(request, '/__ui-fixture/legacy-stats')).toEqual(before)
  await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  await page.getByRole('button', { name: '채택 확인 실행', exact: true }).dblclick()
  await expect(panel.getByTestId('legacy-adoption-saved')).toBeVisible()
  const adopted = await get(request, '/__ui-fixture/legacy-stats')
  expect(adopted.counts.proofs).toBe(before.counts.proofs + 1)
  expect(adopted.counts.ledgers).toBe(before.counts.ledgers + 1)
  expect(adopted.counts.tca).toBe(before.counts.tca)
  expect(adopted.original).toEqual(before.original)
  await panel.getByRole('button', { name: '채택 원장 TC 미리보기', exact: true }).click()
  await expect(
    panel.getByLabel('채택 원장 TC 미리보기').getByTestId('tc-preview-total'),
  ).toBeVisible()
  await panel.getByRole('button', { name: '채택 원장 새 TC 고정', exact: true }).click()
  await page.getByRole('button', { name: '채택 확인 실행', exact: true }).dblclick()
  await expect(panel.getByTestId('legacy-adoption-fixed')).toBeVisible()
  const url = new URL(page.url()),
    run = url.searchParams.get('legacyTcaRun')!,
    ledgerId = url.searchParams.get('legacyLedger')!,
    projectionId = url.searchParams.get('legacyProjection')!
  const view = (await get(
    request,
    `${base}/tca-evaluations/${run}?dataMode=demo`,
  )) as TcaEvaluationView
  const ledger = (await get(
    request,
    `${base}/tca-ledgers/${ledgerId}?dataMode=demo&revisionId=${view.document!.scenario.tca.ledgerRevisionId}`,
  )) as TcaServerLedger
  expect(ledger.revision.lines.every((l) => l.tags.includes('legacy-service-bindings/1'))).toBe(
    true,
  )
  expect(view.document!.result.claimEligibility.realizedSavings).toBe(false)
  const fixed = panel.getByTestId('legacy-adoption-fixed'),
    button = fixed.getByRole('button', { name: '총비용 근거 상세', exact: true }),
    drawer = page.getByRole('dialog', { name: '고정 비용 근거 상세' })
  await button.click()
  await expect(drawer).toContainText(`고정 원천 증명 ${projectionId}`)
  for (const line of ledger.revision.lines)
    await expect(drawer).toContainText(`원천 행 ${line.sourceProjection!.rowKey}`)
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(fixed).toContainText(view.fingerprint)
  await button.click()
  await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: resolve(out, 'bridge-mobile.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await page.goto('/enterprise/synthetic-server/screens/service')
  await page.goBack()
  await expect(fixed).toContainText(view.fingerprint)
  const after = await get(request, '/__ui-fixture/legacy-stats')
  expect(after.original).toEqual(before.original)
  expect(after.counts.tca).toBe(before.counts.tca + 1)
  expect(
    (await get(request, `${base}/tca-evaluations/${b.initialRunId}?dataMode=demo`)).document,
  ).toEqual(old.document)
  await writeFile(
    resolve(out, 'bridge-evidence.json'),
    JSON.stringify(
      {
        scope:
          'actual canonical Next/API and new memory SQL; declared whole mapping / synthetic planning; no actual savings/approval',
        draft,
        bindings,
        preview,
        view,
        ledger,
        before,
        adopted,
        after,
        mappingPinUiDisplay: 'UNRUN; original immutable engine source proof drawer verified',
      },
      null,
      2,
    ),
  )
})
