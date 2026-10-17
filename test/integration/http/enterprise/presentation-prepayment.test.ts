import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractAnalysisCases } from '@/infrastructure/enterprise/presentation-contract-analysis-seed'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createContractRecognitionPolicyRoutes } from '@/infrastructure/http/routes/enterprise-contract-recognition-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'

describe('고정 계약에서 읽는 선납 원가·미사용·환급의 정상 API', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })

  it('원가와 미사용을 기존 엔진으로 계산하고 지급 계획·의무·환급을 구분한다', async () => {
    const requestNow = () => new Date()
    const deps = { ...f.deps, requestNow, currentAccess: f.evidenceDeps.currentAccess }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow,
      clock: { now: () => requestNow().toISOString() },
    }
    const routes = createEnterpriseInvestmentComparisonRoutes({
      ...deps,
      contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
    })
    expect(routes.contractPrepaymentPreview).toBeTypeOf('function')
    const originals = await seedPresentationContractCases(deps, evidenceDeps, f.input)
    const rows = await seedPresentationContractAnalysisCases(deps, evidenceDeps, {
      ...f.input,
      contracts: originals,
    })
    const prepared = rows.find((row) => row.catalogKey === 'CS-E02')!
    const contract = prepared.contracts[0]!
    const { organizationId } = f.input
    const path = `/api/organizations/${organizationId}/enterprise/contract-prepayment-previews`
    const input = {
      dataMode: 'demo',
      contract: { entityId: contract.identity.id, revisionId: contract.revision.id },
      prepaidEventId: contract.revision.paymentEvents.find((event) =>
        event.id.endsWith(':prepayment'),
      )!.id,
      asOfMonth: '2026-11',
      refundPolicy: 'non_refundable',
    }
    const post = (body: unknown) =>
      callRoute(routes.contractPrepaymentPreview, f.request(path, 'POST', body), { organizationId })
    const counts = async () =>
      (
        await f.database.client.query<{ audits: number; contracts: number; revisions: number }>(
          'select (select count(*)::int from audit_events) audits,' +
            '(select count(*)::int from enterprise_commercial_contracts) contracts,' +
            '(select count(*)::int from enterprise_commercial_contract_revisions) revisions',
        )
      ).rows[0]
    const before = await counts()
    const response = await post(input)
    expect(response).toMatchObject({
      status: 200,
      headers: expect.any(Headers),
      body: {
        format: 'ai-cost-dashboard/contract-prepayment-preview',
        persisted: false,
        authorizationCreated: false,
        result: {
          asOf: '2026-10-31T15:00:00.000Z',
          asOfMonth: input.asOfMonth,
          prepaidBasis: { amount: '3000000', currency: 'KRW' },
          paymentStatus: 'due',
          paymentConfirmed: false,
          confidence: 'hypothesis',
          serviceMonths: 3,
          elapsedMonths: 1,
          recognized: { amount: '1000000', currency: 'KRW' },
          unused: { amount: '2000000', currency: 'KRW' },
          monthlyRecognition: Array.from({ length: 3 }, () => ({
            amount: '1000000',
            currency: 'KRW',
          })),
          futurePayments: { amount: '1000000', currency: 'KRW' },
          contractObligations: {
            hypothetical: { amount: '4000000', currency: 'KRW' },
            confirmed: { amount: '0', currency: 'KRW' },
          },
          refundable: { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
          refundBasis: 'management_assumption',
          paymentCreated: false,
          claimEligibility: { actualRefund: false, realizedSavings: false },
        },
      },
    })
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect((response.body as { result: object }).result).not.toHaveProperty('paid')
    expect((await post(input)).body).toEqual(response.body)
    expect(await counts()).toEqual(before)
    expect(await post({ ...input, asOfMonth: '2026-12' })).toMatchObject({
      status: 200,
      body: { result: { recognized: { amount: '2000000' }, unused: { amount: '1000000' } } },
    })
    expect(await post({ ...input, asOfMonth: '2027-01' })).toMatchObject({
      status: 200,
      body: {
        result: {
          recognized: { amount: '3000000' },
          unused: { amount: '0' },
          futurePayments: { amount: '0' },
          contractObligations: { hypothetical: { amount: '4000000' } },
        },
      },
    })
    expect(await post({ ...input, refundPolicy: 'unknown' })).toMatchObject({
      status: 200,
      body: {
        result: { refundable: { status: 'unknown', reasonCode: 'REFUND_TERMS_UNCONFIRMED' } },
      },
    })
    expect(await post({ ...input, prepaid: { amount: '1', currency: 'KRW' } })).toMatchObject({
      status: 400,
    })
    expect(await post({ ...input, elapsedMonths: 3 })).toMatchObject({ status: 400 })
    expect(await post({ ...input, asOfMonth: '2026-11-15' })).toMatchObject({
      status: 422,
    })
    expect(await post({ ...input, asOfMonth: '2026-09' })).toMatchObject({
      status: 422,
    })
    expect(await post({ ...input, prepaidEventId: 'does-not-exist' })).toMatchObject({
      status: 404,
    })
    expect(await post({ ...input, dataMode: 'customer' })).toMatchObject({ status: 404 })
    expect(
      await post({
        ...input,
        contract: { ...input.contract, entityId: '55555555-5555-4555-8555-555555555555' },
      }),
    ).toMatchObject({ status: 404 })
    const original = originals.find((row) => row.catalogKey === 'CS-E02')!.contracts[0]!
    expect(
      await post({
        ...input,
        contract: { entityId: original.identity.id, revisionId: original.revision.id },
      }),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
    expect(await counts()).toEqual(before)
    await f.role('approver')
    expect(await post(input)).toMatchObject({ status: 200 })
    await f.role('viewer')
    expect(await post(input)).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    await f.role('admin')

    // 결과 반환 전 현재 처리 권리가 회수되면 파생 금액을 반환하지 않습니다.
    const source = await deps.unitOfWork.readSnapshot(async (tx) => {
      const ref = contract.revision.evidence[0]!
      if (ref.scope !== 'organization') throw Error('scope')
      const evidence = await tx.evidence.getEvidence(
        { scope: 'organization', ...f.input },
        ref.revisionId,
      )
      if (!evidence) throw Error('evidence')
      const rights = await tx.evidence.requireCurrentRights(
        evidence.context,
        evidence.sourceRevisionId,
        ['read'],
        requestNow().toISOString(),
      )
      return { context: evidence.context, sourceId: evidence.sourceRevisionId, rights }
    })
    const revoke = async () =>
      callRoute(
        createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${source.sourceId}/rights`, 'POST', {
          context: source.context,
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
        { sourceRevisionId: source.sourceId },
      )
    let reads = 0
    const nativeReader = new ContractRecognitionPolicies(deps)
    const changingRoutes = createEnterpriseInvestmentComparisonRoutes({
      ...deps,
      contractTransitionRecognitionReader: {
        readFixed: async (...args: Parameters<ContractRecognitionPolicies['readFixed']>) => {
          if (++reads === 2) expect(await revoke()).toMatchObject({ status: 201 })
          return nativeReader.readFixed(...args)
        },
      },
    })
    expect(
      await callRoute(changingRoutes.contractPrepaymentPreview, f.request(path, 'POST', input), {
        organizationId,
      }),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
    expect(reads).toBe(2)
    expect(await post(input)).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
    const policyRoutes = createContractRecognitionPolicyRoutes(deps)
    expect(
      await callRoute(
        policyRoutes.read,
        f.request(
          `/api/organizations/${organizationId}/enterprise/contract-recognition-policies/${contract.policy.id}?dataMode=demo&contractRevisionId=${contract.revision.id}`,
        ),
        { organizationId, policyRevisionId: contract.policy.id },
      ),
    ).toMatchObject({ status: 200 })
    expect(await counts()).toMatchObject({ ...before, audits: before!.audits + 1 })
  })
})
