import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import {
  cashTotalInPeriod,
  remainingContractObligations,
} from '@/domain/enterprise/contract-cash-schedule'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { callRoute } from '../../../support/http'

describe('공급 조건·지급 계획의 실제 API·DB 준비', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeEach(async () => {
    f = await createPresentationFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })

  it('8개 공급 조건의 수요·선납·전환·통화·기한을 고정하고 반복 저장을 방지한다', async () => {
    const first = await seedPresentationContractCases(f.deps, f.evidenceDeps, f.input)
    expect(first).toHaveLength(6)
    expect(first.flatMap((row) => row.contracts)).toHaveLength(8)
    const get = (key: string) => first.find((row) => row.catalogKey === key)!
    const demand = get('CS-E01').contracts.map((row) =>
      cashTotalInPeriod(
        f.input,
        f.dataset.planningPeriod,
        row.revision.currency,
        row.revision.paymentEvents,
      ).amount.toString(),
    )
    expect(demand).toEqual(['-1500000', '-3000000'])
    const prepaid = get('CS-E02').contracts[0]!.revision
    expect(
      remainingContractObligations(
        f.input,
        'KRW',
        prepaid.paymentEvents,
        '2026-11-01T00:00:00+09:00',
      ),
    ).toMatchObject({ confirmed: expect.objectContaining({ currency: 'KRW' }) })
    expect(
      remainingContractObligations(
        f.input,
        'KRW',
        prepaid.paymentEvents,
        '2026-11-01T00:00:00+09:00',
      ).confirmed.amount.toString(),
    ).toBe('0')
    expect(
      prepaid.paymentEvents.every(
        (row) => row.confidence === 'hypothesis' && row.paymentStatus === 'due',
      ),
    ).toBe(true)
    expect(prepaid.recognitionPolicyRevisionId).toBeNull()
    expect(
      get('CS-E03').contracts[1]?.revision.paymentEvents.some(
        (row) => row.id.includes('termination') && row.amount.amount.toString() === '-2000000',
      ),
    ).toBe(true)
    expect(get('CS-E05').contracts[0]?.revision.currency).toBe('USD')
    expect(get('CS-E06').contracts[0]?.revision).toMatchObject({
      termination: 'unknown',
      renewalNoticeAt: '2026-10-15T17:00:00+09:00',
      renewalNoticeTimeZone: 'Asia/Seoul',
    })
    for (const row of first.flatMap((item) => item.contracts)) {
      expect(row.revision.status).toBe('hypothesis')
      expect(row.revision.executedAt).toBeNull()
    }
    const count = async () =>
      (
        await f.database.client.query<{ contracts: number; revisions: number; audits: number }>(
          'select (select count(*)::int from enterprise_commercial_contracts) contracts,' +
            '(select count(*)::int from enterprise_commercial_contract_revisions) revisions,' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ contracts: 8, revisions: 8 })
    expect(await seedPresentationContractCases(f.deps, f.evidenceDeps, f.input)).toEqual(first)
    expect(await count()).toEqual(before)

    const { organizationId } = f.input
    const contractRoutes = createEnterpriseInvestmentRoutes(f.deps)
    const fields = {
      name: prepaid.name,
      counterparty: prepaid.counterparty,
      status: 'quote',
      currency: prepaid.currency,
      effectivePeriod: prepaid.effectivePeriod,
      publicPriceReleaseId: null,
      executedAt: null,
      renewalNoticeAt: null,
      renewalNoticeTimeZone: null,
      termination: prepaid.termination,
      recognitionPolicyRevisionId: null,
      paymentEvents: [],
      evidence: prepaid.evidence,
    }
    expect(
      await callRoute(
        contractRoutes.contractCreate,
        f.request(
          `/api/organizations/${organizationId}/enterprise/commercial-contracts`,
          'POST',
          investmentToJson({ dataMode: 'demo', fields }),
        ),
        { organizationId },
      ),
    ).toMatchObject({ status: 422 })
    expect(await count()).toEqual(before)
    const fixed = get('CS-E01').evidence[0]!
    const evidenceRoutes = createEnterpriseEvidenceRoutes(f.evidenceDeps)
    expect(
      await callRoute(
        evidenceRoutes.evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${fixed.source.id}/rights`, 'POST', {
          context: fixed.evidence.context,
          expected: { revisionId: fixed.rights.id, generation: fixed.rights.revisionNo },
          review: {
            evidenceLocation: fixed.rights.evidenceLocation,
            permissions: { ...fixed.rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: fixed.rights.attribution,
            restrictions: [],
          },
        }),
        { sourceRevisionId: fixed.source.id },
      ),
    ).toMatchObject({ status: 201 })
    await expect(
      seedPresentationContractCases(f.deps, f.evidenceDeps, f.input),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect((await count())?.contracts).toBe(8)
  })
})
