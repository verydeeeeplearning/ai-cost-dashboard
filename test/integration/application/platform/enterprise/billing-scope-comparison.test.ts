import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createBillingScopeFixture,
  billingScopePlan,
  billingScopeSelection,
  billingScopeCsvRow,
} from '../../../../support/billing-scope-fixture'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../../support/platform-db'
import type { BillingScopeMapping } from '@/domain/enterprise/billing-scope-comparison'

describe('EE-DATA-06: 실제 로컬 청구 reader와 합성 비교 facade', () => {
  let f: Awaited<ReturnType<typeof createBillingScopeFixture>>
  beforeEach(async () => {
    f = await createBillingScopeFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })
  async function confirmed(rows = [billingScopeCsvRow()]) {
    const { detail } = await f.upload(rows)
    await f.confirm.execute(f.context, detail.import.id, {
      fileHash: detail.import.fileHash,
      expectedCurrentImportIds: [],
    })
    return detail
  }
  it('원래 charge/tax/credit/refund, 부호·UTC·금액·차원을 보존하고 API 차이 -5만 반환한다', async () => {
    const detail = await confirmed([
      billingScopeCsvRow('20', 'charge', 'charge-1'),
      billingScopeCsvRow('2', 'tax', 'tax-1'),
      billingScopeCsvRow('-1', 'credit', 'credit-1'),
      billingScopeCsvRow('-1', 'refund', 'refund-1'),
    ])
    const before = (
      await f.database.client.query('select * from billing_records order by row_number')
    ).rows
    const result = await f.compare.execute(f.context, billingScopeSelection)
    expect(result.costComparison).toMatchObject({
      status: 'calculated',
      planned: '25',
      actual: '20',
      delta: '-5',
      wholeTca: false,
    })
    expect(result.records.map((r) => [r.original.component, r.original.amount])).toEqual([
      ['charge', '20'],
      ['tax', '2'],
      ['credit', '-1'],
      ['refund', '-1'],
    ])
    expect(result.records[0]).toMatchObject({
      importId: detail.import.id,
      sourceHash: detail.import.fileHash,
      parserVersion: 'billing-csv/1',
      original: {
        periodStart: '2026-09-01',
        periodEnd: '2026-10-01',
        costKind: 'invoiced_cost',
        externalProjectId: 'proj_a',
        workspaceId: 'workspace_a',
        modelId: 'model_a',
        taxIncluded: true,
        creditsIncluded: false,
        finalized: true,
      },
      mapping: { scopeKey: 'api' },
    })
    expect(result.realizedRoi.ratio).toBeNull()
    expect(result.saving).toBeNull()
    expect(
      (await f.database.client.query('select * from billing_records order by row_number')).rows,
    ).toEqual(before)
  })
  it('전체 TCA 예산 100과 API 청구 20에서 절감 80과 ROI를 만들지 않는다', async () => {
    await confirmed()
    f.setProjection({
      plan: { ...billingScopePlan, scopeKey: 'tca', amount: '100' },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    const result = await f.compare.execute(f.context, billingScopeSelection)
    expect(result.costComparison).toEqual({
      status: 'unknown',
      reasonCode: 'COMPARISON_SCOPE_MISMATCH',
      wholeTca: false,
    })
    expect(result.realizedRoi.ratio).toBeNull()
    expect(result.saving).toBeNull()
  })
  it('정상 행 일부만 확정한 청구에서는 전체 차이를 계산하지 않는다', async () => {
    const { detail } = await f.upload([
      billingScopeCsvRow(),
      billingScopeCsvRow('2', 'tax', 'tax-1'),
    ])
    await f.confirm.execute(f.context, detail.import.id, {
      fileHash: detail.import.fileHash,
      expectedCurrentImportIds: [],
      selectedRows: [2],
    })
    const result = await f.compare.execute(f.context, billingScopeSelection)
    expect(result.records).toHaveLength(1)
    expect(result.costComparison).toMatchObject({
      status: 'unknown',
      reasonCode: 'INCOMPLETE_SCOPE',
    })
  })
  it('일별 자료 중 누락된 날짜를 0원으로 채우지 않는다', async () => {
    await confirmed([
      billingScopeCsvRow('10', 'charge', 'day1', '2026-09-01', '2026-09-02'),
      billingScopeCsvRow('10', 'charge', 'day3', '2026-09-03', '2026-09-04'),
    ])
    const period = { ...billingScopePlan.period, end: '2026-09-04T00:00:00.000Z' }
    f.setProjection({
      plan: { ...billingScopePlan, period },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    expect(
      (await f.compare.execute(f.context, { ...billingScopeSelection, period })).costComparison,
    ).toMatchObject({ status: 'unknown', reasonCode: 'INCOMPLETE_SCOPE' })
  })
  it('완전한 연속 일별 청구는 원래 일 구간을 유지하면서 정확히 합산한다', async () => {
    await confirmed([
      billingScopeCsvRow('10', 'charge', 'day1', '2026-09-01', '2026-09-02'),
      billingScopeCsvRow('10', 'charge', 'day2', '2026-09-02', '2026-09-03'),
    ])
    const period = { ...billingScopePlan.period, end: '2026-09-03T00:00:00.000Z' }
    f.setProjection({
      plan: { ...billingScopePlan, period },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    const result = await f.compare.execute(f.context, { ...billingScopeSelection, period })
    expect(result.costComparison).toMatchObject({ status: 'calculated', actual: '20', delta: '-5' })
    expect(result.records.map((r) => r.original.periodStart)).toEqual(['2026-09-01', '2026-09-02'])
  })
  it('월 청구를 1일 비교에 임의 일할하지 않는다', async () => {
    await confirmed()
    const period = { ...billingScopePlan.period, end: '2026-09-02T00:00:00.000Z' }
    f.setProjection({
      plan: { ...billingScopePlan, period },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    const result = await f.compare.execute(f.context, { ...billingScopeSelection, period })
    expect(result.costComparison.status).toBe('unknown')
    expect(result.records[0]!.original.periodEnd).toBe('2026-10-01')
  })
  it.each([
    ['현금', { recognitionBasis: 'cash' }],
    ['다른 경계', { boundaryRevisionId: '00000000-0000-4000-8000-000000008020' }],
    ['다른 정의', { definitionRevisionId: '00000000-0000-4000-8000-000000008021' }],
    ['다른 서비스', { serviceId: '00000000-0000-4000-8000-000000008022' }],
    ['다른 모드', { dataMode: 'customer' }],
  ] as readonly (readonly [string, Partial<BillingScopeMapping>])[])(
    '%s 매핑을 비용/성과/가치의 공통 범위로 결합하지 않는다',
    async (_label, mapping) => {
      await confirmed()
      f.setMapping(mapping)
      expect(
        (await f.compare.execute(f.context, billingScopeSelection)).costComparison,
      ).toMatchObject({ status: 'unknown', reasonCode: 'COMPARISON_SCOPE_MISMATCH' })
    },
  )
  it('고정 환율 없는 USD 청구를 KRW 예산으로 바꾸지 않는다', async () => {
    await confirmed()
    f.setProjection({
      plan: { ...billingScopePlan, currency: 'KRW' },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    expect((await f.compare.execute(f.context, billingScopeSelection)).costComparison.status).toBe(
      'unknown',
    )
  })
  it('UTC 청구의 현지 월 해석을 보류하고 원래 UTC 날짜를 반환한다', async () => {
    await confirmed()
    const period = { ...billingScopePlan.period, timeZone: 'Asia/Seoul' }
    f.setProjection({
      plan: { ...billingScopePlan, period },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    const result = await f.compare.execute(f.context, { ...billingScopeSelection, period })
    expect(result.costComparison).toMatchObject({
      status: 'unknown',
      reasonCode: 'BILLING_UTC_PERIOD_REQUIRED',
    })
    expect(result.records[0]!.original.periodStart).toBe('2026-09-01')
  })
  it('업무 매핑 미입수 상태를 명시하며 청구 조회를 유지한다', async () => {
    await confirmed()
    f.setMissingMapping(true)
    const result = await f.compare.execute(f.context, billingScopeSelection)
    expect(result.records[0]!.mapping).toBeNull()
    expect(result.costComparison).toMatchObject({ reasonCode: 'BILLING_MAPPING_MISSING' })
  })
  it('보고 비용과 확정 청구를 독립 조회하고 이중 합산하지 않는다', async () => {
    await confirmed()
    await confirmed([
      billingScopeCsvRow('30', 'charge', 'reported-1', '2026-09-01', '2026-10-01', 'reported_cost'),
    ])
    expect(
      (await f.compare.execute(f.context, billingScopeSelection)).costComparison,
    ).toMatchObject({ actual: '20' })
    expect(
      (await f.compare.execute(f.context, { ...billingScopeSelection, costKind: 'reported_cost' }))
        .costComparison,
    ).toMatchObject({ actual: '30' })
  })
  it('편익 미입수일 때 V11 실현 ROI는 미산정이며 0%나 가정값이 아니다', async () => {
    await confirmed()
    const result = await f.compare.execute(f.context, {
      ...billingScopeSelection,
      join: 'cost_outcome_value',
    })
    expect(result.joinedScope).toEqual({ status: 'unknown', reasonCode: 'OUTCOME_MISSING' })
    expect(result.realizedRoi).toEqual({
      status: 'unknown',
      reasonCode: 'OUTCOME_MISSING',
      ratio: null,
    })
  })
  it('정정 전 지문은 충돌하고 원래 배치·승인 예산·고정 결과는 유지한다', async () => {
    const old = await confirmed()
    const original = await f.compare.execute(f.context, billingScopeSelection)
    const budgets = (await f.database.client.query('select * from budget_baselines order by id'))
      .rows
    const runs = (await f.database.client.query('select * from calculation_runs order by id')).rows
    const correction = await f.upload([billingScopeCsvRow('22')])
    await f.confirm.execute(f.context, correction.detail.import.id, {
      fileHash: correction.detail.import.fileHash,
      expectedCurrentImportIds: [old.import.id],
      replace: true,
    })
    const current = await f.compare.execute(f.context, billingScopeSelection)
    expect(current.costComparison).toMatchObject({ actual: '22', delta: '-3' })
    expect(current.headImportIds).toEqual([correction.detail.import.id])
    expect(current.dataFingerprint).not.toBe(original.dataFingerprint)
    await expect(
      f.compare.execute(f.context, billingScopeSelection, original.dataFingerprint),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(
      (await f.database.client.query('select * from budget_baselines order by id')).rows,
    ).toEqual(budgets)
    expect(
      (await f.database.client.query('select * from calculation_runs order by id')).rows,
    ).toEqual(runs)
    expect(
      (await f.database.client.query('select id from billing_imports where id=$1', [old.import.id]))
        .rows,
    ).toHaveLength(1)
  })
  it('반복 조회는 같은 지문이고, 오래된 actor 역할은 회수한 권한을 복원하지 않는다', async () => {
    await confirmed()
    const a = await f.compare.execute(f.context, billingScopeSelection)
    expect(
      (await f.compare.execute(f.context, billingScopeSelection, a.dataFingerprint))
        .dataFingerprint,
    ).toBe(a.dataFingerprint)
    await f.database.client.query(
      "update memberships set status='removed', removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(f.compare.execute(f.context, billingScopeSelection)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
  it('응답 직전 권한 회수도 현재 DB에서 다시 검사한다', async () => {
    await confirmed()
    f.beforeRevalidate(async () => {
      await f.database.client.query(
        "update memberships set status='removed', removed_at=now() where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    })
    await expect(f.compare.execute(f.context, billingScopeSelection)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
  it('조직 격리와 미연결 projection을 NOT_FOUND로 처리한다', async () => {
    await confirmed()
    await expect(
      f.compare.execute(
        {
          ...f.context,
          actor: {
            ...f.context.actor,
            userId: '00000000-0000-4000-8000-000000000102',
            verifiedEmail: 'member@example.com',
          },
        },
        { ...billingScopeSelection, organizationId: SECOND_ORG_ID },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.setProjectionMissing(true)
    await expect(f.compare.execute(f.context, billingScopeSelection)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
  it('customer 계약 모드에서도 합성 의존은 실제 고객 실측으로 승격하지 않는다', async () => {
    await confirmed()
    f.setProjection({
      plan: { ...billingScopePlan, dataMode: 'customer' },
      outcome: null,
      values: [],
      counterfactual: null,
    })
    f.setMapping({ dataMode: 'customer' })
    expect(
      (await f.compare.execute(f.context, { ...billingScopeSelection, dataMode: 'customer' }))
        .sourceMode,
    ).toBe('synthetic')
  })
  it('다른 조직의 mapping을 원열 응답과 함께 노출하지 않는다', async () => {
    await confirmed()
    f.setMapping({ organizationId: SECOND_ORG_ID })
    await expect(f.compare.execute(f.context, billingScopeSelection)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
