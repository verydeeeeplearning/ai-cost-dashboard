import { recordEvidence } from '../../../support/enterprise-acceptance/record-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { money } from '../../../unit/domain/tca/ledger-fixture'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

let f: Awaited<ReturnType<typeof createInvestmentFixture>> | undefined
afterEach(async () => f?.database.close())
const base = '/api/organizations/' + ORG_ID + '/enterprise'
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'acceptance-contract-v1',
    applicabilityRevisionId: 'synthetic-only-v1',
  },
]
async function setup() {
  f = await createInvestmentFixture('KRW', 'demo')
  const deps = {
    ...f.dependencies,
    idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
    requestNow: () => new Date(f!.time),
  }
  return {
    f,
    commands: new EnterpriseInvestments(deps),
    routes: createEnterpriseInvestmentComparisonRoutes(deps),
  }
}
describe('V4 실제 고정 자원·계약 개정의 독립 산식', () => {
  it('[EE-FLOW-06 EE-MODEL-06]같은3M원천의배부 A−300k/B+300k와조직회피0은 동시에 나온다', async () => {
    const { f, commands, routes } = await setup()
    const line = {
      id: randomUUID(),
      economicEventId: randomUUID(),
      sourceLineKey: 'shared-support',
      cost: calculatedCost(money('3000000')),
      recognitionBasis: 'period_cost' as const,
      period: f.period,
      inclusion: 'included' as const,
      exclusionReason: null,
      includedInEconomicEventId: null,
      provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
    }
    const pool = await commands.reviseResource(f.context, {
      scope: f.scope,
      fields: {
        name: '공유 지원',
        lifecycle: 'available',
        kind: 'support',
        period: f.period,
        unit: 'person_minute',
        populationId: 'same-shared-pool',
        capacity: null,
        currency: 'KRW',
        costLines: [line],
      },
    })
    const second = await new BusinessServices(f.dependencies).create(f.context, {
      scope: f.scope,
      fields: {
        name: '지원 부담 증가 팀',
        purpose: '동일 원천 배부',
        ownerRole: '운영',
        consumerScope: '내부',
        organizationalUnitId: null,
        effectivePeriod: f.period,
      },
    })
    const fields = (a: string, b: string) => ({
      poolRevisionId: pool.revision.id,
      sourceCostLineId: line.id,
      policy: { kind: 'fixed_ratio' as const, minorUnit: '1' },
      recipients: [
        { serviceRevisionId: f.service.revision.id, weight: a },
        { serviceRevisionId: second.revision.id, weight: b },
      ],
    })
    const before = await commands.reviseAllocation(f.context, {
      scope: f.scope,
      fields: fields('0.6', '0.3'),
    })
    const after = await commands.reviseAllocation(f.context, {
      scope: f.scope,
      entityId: before.revision.entityId,
      expectedRevisionId: before.revision.id,
      expectedGeneration: 1,
      fields: fields('0.5', '0.4'),
    })
    const body = {
      dataMode: 'demo',
      currency: 'KRW',
      period: f.period,
      basis: 'period_cost',
      sources: [
        {
          resourceId: pool.identity.id,
          resourceRevisionId: pool.revision.id,
          costLineId: line.id,
          kind: 'shared',
          removed: false,
          removable: null,
        },
      ],
      allocationChanges: [
        { beforeRevisionId: before.revision.id, afterRevisionId: after.revision.id },
      ],
    }
    const rows = async () =>
      (
        await f.database.client.query(
          'select id,payload_hash,payload::text from enterprise_resource_allocation_revisions order by id',
        )
      ).rows
    const saved = await rows()
    const response = await callRoute(
      routes.resourceChangePreview,
      f.request(base + '/resource-change-previews', 'POST', body),
      { organizationId: ORG_ID },
    )
    expect(response).toMatchObject({
      status: 200,
      body: {
        persisted: false,
        result: {
          before: { amount: '3000000' },
          after: { value: { amount: '3000000' } },
          avoided: { value: { amount: '0' } },
          allocationAmountIsAvoidedCost: false,
        },
      },
    })
    const impacts = (
      response.body as {
        result: {
          allocationImpacts: {
            recipients: {
              serviceRevisionId: string
              delta: { amount: string }
              direction: string
            }[]
            unallocated: unknown
          }[]
        }
      }
    ).result.allocationImpacts[0]!
    expect(
      impacts.recipients.find((row) => row.serviceRevisionId === f.service.revision.id),
    ).toMatchObject({
      delta: { amount: String((3_000_000n * (5n - 6n)) / 10n) },
      direction: 'decreased',
    })
    expect(
      impacts.recipients.find((row) => row.serviceRevisionId === second.revision.id),
    ).toMatchObject({
      delta: { amount: String((3_000_000n * (4n - 3n)) / 10n) },
      direction: 'increased',
    })
    expect(impacts.unallocated).toMatchObject({
      before: { amount: '300000' },
      after: { amount: '300000' },
      delta: { amount: '0' },
    })
    expect(await rows()).toEqual(saved)
    await recordEvidence('shared-allocation', { body, response, saved, after: await rows() })
  }, 60_000)

  it('[EE-FLOW-07 EE-MODEL-06 EE-VERIFY-04]잔여3M약정과전환3.1M중복운영은6.1M이고기존의무누락은미확인이다', async () => {
    const { f, commands, routes } = await setup()
    const contract = (name: string, amounts: string[]) =>
      commands.reviseContract(f.context, {
        scope: f.scope,
        fields: {
          name,
          counterparty: '합성 공급자',
          status: 'hypothesis',
          currency: 'KRW',
          effectivePeriod: f.period,
          publicPriceReleaseId: null,
          executedAt: null,
          renewalNoticeAt: null,
          renewalNoticeTimeZone: null,
          termination: 'non_cancellable',
          recognitionPolicyRevisionId: null,
          evidence,
          paymentEvents: amounts.map((amount, index) => ({
            id: 'payment-' + index,
            at: new Date(Date.parse(f.period.start) + index * 86400000).toISOString(),
            amount: money(amount),
            kind: 'payment',
            paymentStatus: 'due',
            confidence: 'hypothesis',
            evidence,
          })),
        },
      })
    const existing = await contract('잔여 의무', ['-1000000', '-1000000', '-1000000'])
    const transition = await contract('전환·중복운영', ['-3100000'])
    const a = { entityId: existing.identity.id, revisionId: existing.revision.id },
      b = { entityId: transition.identity.id, revisionId: transition.revision.id }
    const body = {
      dataMode: 'demo',
      currency: 'KRW',
      period: f.period,
      asOf: f.period.start,
      keep: [a],
      change: [a, b],
    }
    const stored = async () =>
      (
        await f.database.client.query(
          'select id,payload_hash,payload::text from enterprise_commercial_contract_revisions order by id',
        )
      ).rows
    const before = await stored()
    const preview = (fields: unknown) =>
      callRoute(
        routes.contractTransitionPreview,
        f.request(base + '/contract-transition-previews', 'POST', fields),
        { organizationId: ORG_ID },
      )
    const first = await preview(body),
      incomplete = await preview({ ...body, change: [b] })
    await recordEvidence('contract-overlap', {
      body,
      first,
      incomplete,
      before,
      after: await stored(),
    })
    expect(first).toMatchObject({
      status: 200,
      body: {
        result: {
          cash: {
            keepOutflow: { amount: String(3n * 1_000_000n) },
            switchOutflow: { amount: String(3n * 1_000_000n + 3_100_000n) },
          },
          incrementalOutflow: { status: 'calculated', value: { amount: '3100000' } },
          periodCost: { status: 'unknown' },
        },
      },
    })
    expect(incomplete).toMatchObject({
      status: 200,
      body: {
        result: {
          incrementalOutflow: { status: 'unknown', reasonCode: 'REMAINING_OBLIGATIONS_OMITTED' },
        },
      },
    })
    expect(await stored()).toEqual(before)
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
  }, 60_000)
})
