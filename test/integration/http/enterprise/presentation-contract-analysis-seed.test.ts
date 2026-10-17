import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractAnalysisCases } from '@/infrastructure/enterprise/presentation-contract-analysis-seed'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createContractRecognitionPolicyRoutes } from '@/infrastructure/http/routes/enterprise-contract-recognition-api'
import { createEnterpriseInvestmentPlanRoutes } from '@/infrastructure/http/routes/enterprise-investment-plans-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'

describe('계약 다중 사례의 고정 정책·소비·전환 비교 연결', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeEach(async () => {
    f = await createPresentationFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  it('원본 8개를 보존하고 날짜별 지급·기간 원가·미확인과 잔량을 정상 API로 재현한다', async () => {
    const requestNow = () => new Date()
    const deps = { ...f.deps, requestNow, currentAccess: f.evidenceDeps.currentAccess }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow,
      clock: { now: () => requestNow().toISOString() },
    }
    const contracts = await seedPresentationContractCases(deps, evidenceDeps, f.input)
    const input = { ...f.input, contracts }
    const result = await seedPresentationContractAnalysisCases(deps, evidenceDeps, input)
    expect(result.map((row) => row.catalogKey)).toEqual([
      'CS-E01',
      'CS-E02',
      'CS-E03',
      'CS-E04',
      'CS-E05',
      'CS-E06',
    ])
    const get = (key: string) => result.find((row) => row.catalogKey === key)!
    const demand = get('CS-E01').previews.map((row) => row.document.result)
    expect(demand.map((row) => row.cash.keepOutflow)).toEqual([
      { amount: '1500000', currency: 'KRW' },
      { amount: '3000000', currency: 'KRW' },
    ])
    expect(demand.map((row) => row.periodCosts.keep)).toEqual([
      { status: 'calculated', value: { amount: '1500000', currency: 'KRW' } },
      { status: 'calculated', value: { amount: '3000000', currency: 'KRW' } },
    ])
    const prepaid = get('CS-E02')
    expect(prepaid.consumption).toMatchObject({
      balance: { opening: '120000', consumed: '40000', closing: '80000' },
      paymentCreated: false,
      confidence: 'hypothesis',
    })
    expect(prepaid.prepayments).toHaveLength(4)
    expect(
      prepaid.prepayments!.slice(0, 3).map((row) => row.document.result.unused.amount),
    ).toEqual(['3000000', '2000000', '1000000'])
    expect(prepaid.prepayments![3]!.document.result.refundable).toMatchObject({
      status: 'unknown',
      reasonCode: 'REFUND_TERMS_UNCONFIRMED',
    })
    expect(prepaid.previews.map((row) => row.document.result.periodCosts.keep)).toEqual(
      ['3000000', '2000000', '1000000'].map((amount) => ({
        status: 'calculated',
        value: { amount, currency: 'KRW' },
      })),
    )
    expect(prepaid.previews[0]!.document.result.cash.keepOutflow).toEqual({
      amount: '4000000',
      currency: 'KRW',
    })
    expect(prepaid.previews[1]!.document.result.keepObligations).toMatchObject({
      confirmed: { amount: '0', currency: 'KRW' },
      hypothetical: { amount: '4000000', currency: 'KRW' },
      futureHypothetical: { amount: '1000000', currency: 'KRW' },
    })
    const replacement = get('CS-E03').previews[0]!.document.result
    expect(replacement.incrementalOutflow).toMatchObject({
      status: 'unknown',
      reasonCode: 'REMAINING_OBLIGATIONS_OMITTED',
    })
    expect(replacement.missingObligations).toHaveLength(3)
    expect(replacement.cash.switchOutflow).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '8100000', currency: 'KRW' },
    })
    const dates = get('CS-E04').previews
    expect(dates.map((row) => row.document.result.periodCosts.keep)).toEqual(
      ['3000000', '2000000', '1000000'].map((amount) => ({
        status: 'calculated',
        value: { amount, currency: 'KRW' },
      })),
    )
    expect(dates.map((row) => row.document.result.overdueObligations.keep.length)).toEqual([
      0, 1, 2,
    ])
    expect(dates[1]!.document.result.cash.keepOutflow).toMatchObject({
      status: 'unknown',
      reasonCode: 'PAYMENT_TIMING_UNCONFIRMED',
      knownPartial: { amount: '2000000', currency: 'KRW' },
    })
    expect(new Set(dates.map((row) => row.document.inputManifest.keep[0]!.revisionId)).size).toBe(1)
    expect(new Set(dates.map((row) => row.document.fingerprint)).size).toBe(3)
    expect(get('CS-E05').previews[0]!.document.result.cash.keepOutflow).toEqual({
      amount: '3000',
      currency: 'USD',
    })
    for (const row of get('CS-E06').previews) {
      expect(row.document.result.incrementalOutflow).toMatchObject({
        status: 'unknown',
        reasonCode: 'TERMINATION_TERMS_UNCONFIRMED',
      })
      expect(row.document.authorizationCreated).toBe(false)
    }
    for (const row of result) {
      for (const contract of row.contracts) {
        expect(contract.revision).toMatchObject({ status: 'hypothesis', executedAt: null })
        expect(
          contract.revision.paymentEvents.every(
            (event) => event.paymentStatus === 'due' && event.confidence === 'hypothesis',
          ),
        ).toBe(true)
      }
      for (const preview of row.previews) {
        expect(preview.document).toMatchObject({ persisted: false, authorizationCreated: false })
        expect(preview.document.result.claimEligibility.realizedSavings).toBe(false)
      }
    }
    const count = async () =>
      (
        await f.database.client.query<{
          contracts: number
          revisions: number
          policies: number
          consumption: number
          audits: number
        }>(
          'select (select count(*)::int from enterprise_commercial_contracts) contracts,' +
            '(select count(*)::int from enterprise_commercial_contract_revisions) revisions,' +
            '(select count(*)::int from enterprise_contract_recognition_policy_revisions) policies,' +
            '(select count(*)::int from enterprise_contract_consumptions) consumption,' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const beforeReplay = await count()
    expect(beforeReplay).toMatchObject({ contracts: 8, revisions: 17, policies: 8, consumption: 1 })
    expect(await seedPresentationContractAnalysisCases(deps, evidenceDeps, input)).toEqual(result)
    expect(await count()).toEqual(beforeReplay)
    await expect(
      seedPresentationContractAnalysisCases(deps, evidenceDeps, { ...input, dataMode: 'customer' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const tampered = contracts.map((row) =>
      row.catalogKey !== 'CS-E01'
        ? row
        : {
            ...row,
            contracts: row.contracts.map((contract, index) =>
              index !== 0
                ? contract
                : { ...contract, revision: { ...contract.revision, currency: 'USD' } },
            ),
          },
    )
    await expect(
      seedPresentationContractAnalysisCases(deps, evidenceDeps, { ...input, contracts: tampered }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const swapped = contracts.map((row) =>
      row.catalogKey !== 'CS-E01'
        ? row
        : {
            ...row,
            contracts: contracts.find((value) => value.catalogKey === 'CS-E03')!.contracts,
          },
    )
    await expect(
      seedPresentationContractAnalysisCases(deps, evidenceDeps, { ...input, contracts: swapped }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(await count()).toEqual(beforeReplay)

    const { organizationId } = f.input
    const contractRoutes = createEnterpriseInvestmentRoutes(deps)
    for (const original of contracts.flatMap((row) => row.contracts)) {
      const response = await callRoute(
        contractRoutes.contractRead,
        f.request(
          `/api/organizations/${organizationId}/enterprise/commercial-contracts/${original.identity.id}?dataMode=demo&revisionId=${original.revision.id}`,
        ),
        { organizationId, contractId: original.identity.id },
      )
      expect(response).toMatchObject({
        status: 200,
        body: {
          revision: {
            id: original.revision.id,
            payloadHash: original.revision.payloadHash,
            recognitionPolicyRevisionId: null,
          },
        },
      })
    }
    const policyRoutes = createContractRecognitionPolicyRoutes(deps)
    const fixed = get('CS-E04').contracts[0]!
    expect(
      await callRoute(
        policyRoutes.read,
        f.request(
          `/api/organizations/${organizationId}/enterprise/contract-recognition-policies/${fixed.policy.id}?dataMode=demo&contractRevisionId=${fixed.revision.id}`,
        ),
        { organizationId, policyRevisionId: fixed.policy.id },
      ),
    ).toMatchObject({ status: 200 })
    const consumption = prepaid.consumption!
    expect(
      await callRoute(
        createEnterpriseInvestmentPlanRoutes(deps).consumptionRead,
        f.request(
          `/api/organizations/${organizationId}/enterprise/contract-consumptions/${consumption.identity.id}?dataMode=demo&revisionId=${consumption.revision.id}`,
        ),
        { organizationId, consumptionId: consumption.identity.id },
      ),
    ).toMatchObject({ status: 200, body: { revision: { id: consumption.revision.id } } })

    // 처리 권리만 회수하면 고정 기록 조회와 새 계산의 허용 여부가 달라집니다.
    const source = contracts.find((row) => row.catalogKey === 'CS-E04')!.evidence[0]!
    expect(
      await callRoute(
        createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${source.source.id}/rights`, 'POST', {
          context: source.evidence.context,
          expected: { revisionId: source.rights.id, generation: source.rights.revisionNo },
          review: {
            evidenceLocation: source.rights.evidenceLocation,
            permissions: { ...source.rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: source.rights.attribution,
            restrictions: [],
          },
        }),
        { sourceRevisionId: source.source.id },
      ),
    ).toMatchObject({ status: 201 })
    const previewRoutes = createEnterpriseInvestmentComparisonRoutes({
      ...deps,
      contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
    })
    expect(
      await callRoute(
        previewRoutes.contractTransitionPreview,
        f.request(
          `/api/organizations/${organizationId}/enterprise/contract-transition-previews`,
          'POST',
          dates[0]!.request,
        ),
        { organizationId },
      ),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
    expect(
      await callRoute(
        policyRoutes.read,
        f.request(
          `/api/organizations/${organizationId}/enterprise/contract-recognition-policies/${fixed.policy.id}?dataMode=demo&contractRevisionId=${fixed.revision.id}`,
        ),
        { organizationId, policyRevisionId: fixed.policy.id },
      ),
    ).toMatchObject({ status: 200 })
    await expect(
      seedPresentationContractAnalysisCases(deps, evidenceDeps, input),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const afterRights = await count()
    expect(afterRights).toMatchObject({ ...beforeReplay, audits: beforeReplay!.audits + 1 })
    await f.role('viewer')
    await expect(
      seedPresentationContractAnalysisCases(deps, evidenceDeps, input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await count()).toEqual(afterRights)
  })
})
