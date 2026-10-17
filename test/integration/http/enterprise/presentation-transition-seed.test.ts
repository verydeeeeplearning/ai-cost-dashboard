import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractAnalysisCases } from '@/infrastructure/enterprise/presentation-contract-analysis-seed'
import { seedPresentationTransitionCase } from '@/infrastructure/enterprise/presentation-transition-seed'

describe('전환 직접 지급 계획과 기존 미지급 의무의 분리', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('한 달 운영 중복을 한 번 포함하고 계약 의무 해제를 확정하지 않는다', async () => {
    const requestNow = () => new Date()
    const deps = { ...f.tcaDeps, requestNow, currentAccess: f.evidenceDeps.currentAccess }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow,
      clock: { now: () => requestNow().toISOString() },
    }
    const raw = await seedPresentationContractCases(deps, evidenceDeps, f.input)
    const contracts = await seedPresentationContractAnalysisCases(deps, evidenceDeps, {
      ...f.input,
      contracts: raw,
    })
    const input = { ...f.input, contracts }
    const value = await seedPresentationTransitionCase(deps, evidenceDeps, input)
    expect(value.catalogKey).toBe('CS-E03')
    expect(value.operatingOverlapPeriod).toEqual({
      start: '2026-10-01T00:00:00+09:00',
      end: '2026-11-01T00:00:00+09:00',
      timeZone: 'Asia/Seoul',
    })
    expect(value.conditionalCash).toMatchObject({
      keepOutflow: { amount: '3000000', currency: 'KRW' },
      switchOutflow: { amount: '5100000', currency: 'KRW' },
      incrementalOutflow: { amount: '2100000', currency: 'KRW' },
    })
    const result = value.evaluation.document.result
    const get = (key: string) =>
      result.alternativeResults.find(
        (row) =>
          row.alternativeRevisionId ===
          value.draft.alternatives.find((alt) => alt.name === key)?.id,
      )!
    expect(get('현재 지급 계획').costs.cash).toEqual({
      status: 'calculated',
      value: { amount: '3000000', currency: 'KRW' },
    })
    expect(get('추가 의무가 없을 때의 전환 계획').costs.cash).toEqual({
      status: 'calculated',
      value: { amount: '5100000', currency: 'KRW' },
    })
    expect(get('잔여 의무 확인 전 전환 검토').costs.cash).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '5100000', currency: 'KRW' },
    })
    expect(result).toMatchObject({ fullTcaRanking: null, selectionRecommended: false })
    expect(result.inputManifest.tcaInputs).toHaveLength(3)
    const baseline = value.draft.alternatives.find((row) => row.name === '현재 지급 계획')!
      .components[0]!.costLines
    const planned = value.draft.alternatives.find(
      (row) => row.name === '추가 의무가 없을 때의 전환 계획',
    )!.components[0]!.costLines
    expect(planned).toHaveLength(5)
    expect(planned.some((row) => row.sourceLineKey.endsWith(':overlap-current-provider'))).toBe(
      false,
    )
    expect(planned[0]!.economicEventId).toBe(baseline[0]!.economicEventId)
    expect(value.obligations.document.result.incrementalOutflow).toMatchObject({
      status: 'unknown',
      reasonCode: 'REMAINING_OBLIGATIONS_OMITTED',
    })
    expect(value.obligations.document.result.missingObligations).toHaveLength(3)
    expect(value.obligations.document.result.overlap).toMatchObject({
      hours: '2208',
      actualExecution: false,
    })
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from enterprise_commercial_contract_revisions) contracts,(select count(*)::int from enterprise_decision_evaluations) evaluations,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ contracts: 17, evaluations: 1 })
    expect(await seedPresentationTransitionCase(deps, evidenceDeps, input)).toEqual(value)
    expect(await count()).toEqual(before)
    await f.role('viewer')
    await expect(seedPresentationTransitionCase(deps, evidenceDeps, input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(await count()).toEqual(before)
  }, 120000)
})
