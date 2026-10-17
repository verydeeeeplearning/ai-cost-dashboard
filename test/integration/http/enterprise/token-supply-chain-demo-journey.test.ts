import { afterEach, describe, expect, it } from 'vitest'
import { createTokenSupplyChainDemoJourney } from '../../../support/token-supply-chain-demo-journey'

// 세 전체 SQL 여정의 준비 시간은 별도 HTTP 지연 목표와 구분합니다.
describe('세 업무의 등록 공급망 시연 저장', () => {
  let f: Awaited<ReturnType<typeof createTokenSupplyChainDemoJourney>> | undefined
  afterEach(async () => {
    await f?.close()
    f = undefined
  })
  it('한 DB의 세 실제 안건이 등록→job→고정→선택→적용→후속 원천을 고정 ID로 이어갑니다', async () => {
    f = await createTokenSupplyChainDemoJourney()
    expect(f.publicReference).toMatchObject({
      priceStatus: 'unavailable',
      reasonCode: 'PRICE_EFFECTIVE_DATE_UNKNOWN',
      publishedReleaseId: null,
    })
    expect(f.publicReference.priceRevisionIds).toHaveLength(2)
    expect(f.publicReference.originalCatalogHash).toMatch(/^[a-f0-9]{64}$/)
    expect(f.cases.map((value) => value.name)).toEqual([
      '실시간 고객 지원',
      '문서 일괄 검토',
      '상품 API 운영',
    ])
    expect(new Set(f.cases.map((value) => value.serviceId)).size).toBe(3)
    expect(new Set(f.cases.map((value) => value.caseId)).size).toBe(3)
    for (const value of f.cases) {
      expect(value.frozen.document.inputManifest.input.scenarioIds).toContain(value.scenarioId)
      expect(value.selection).toMatchObject({
        evaluationRunId: value.frozen.id,
        selectedAlternativeRevisionId: value.alternativeRevisionId,
        evaluationContractVersion: 'token-supply-chain/1',
        dataMode: 'demo',
      })
      const observation = value.execution.observations.at(-1)
      expect(observation).toMatchObject({
        decisionRecordId: value.selection.id,
        outcome: 'applied',
        syntheticDependency: true,
      })
      expect(Date.parse(observation!.occurredAt)).toBeGreaterThanOrEqual(
        Date.parse(value.selection.recordedAt),
      )
      expect(value.followup.selection.id).toBe(value.selection.id)
      expect(value.followup).toHaveProperty('supplyChain.expectedEvaluation.id', value.frozen.id)
    }
    const persisted = await f.fixture.database.client.query<{ n: number }>(
      "select count(*)::int n from enterprise_decision_records where payload->>'evaluationContractVersion'=$1",
      ['token-supply-chain/1'],
    )
    expect(persisted.rows[0]?.n).toBeGreaterThanOrEqual(3)
  }, 120_000)
  it('고정 예상과 적용 뒤 등록한 관측을 구분하며 실제 고객·현금 절감 확인으로 표시하지 않습니다', async () => {
    f = await createTokenSupplyChainDemoJourney()
    for (const value of f.cases) {
      expect(value.frozen.document.result.syntheticDependency).toBe(true)
      const followup = value.followup.supplyChain
      expect(followup).toBeDefined()
      expect(followup?.result.claimEligibility).toEqual({
        causalEffect: false,
        realizedSavings: false,
        financeConfirmed: false,
      })
      expect(followup?.result.actual.appliedConfiguration?.evidenceRevisionId).toBe(
        value.observationEvidenceRevisionId,
      )
      expect(followup?.result.requiresCurrentAccessCheck).toBe(true)
    }
  }, 120_000)
})
