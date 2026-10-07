import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
  DecisionTargetInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

type Kind = 'resource' | 'contract' | 'portfolio'
let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
afterEach(async () => f?.database.close())
const path = `/api/organizations/${ORG_ID}/enterprise/decision-cases`
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const time = '2026-10-07T00:00:00Z'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
async function ready(kind: Kind) {
  f = await createProjectHttpFixture()
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const meta = () => ({
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
  })
  const poolValue: ResourcePoolRevision = {
    ...meta(),
    name: '합성 자원',
    lifecycle: 'planned',
    kind: 'software',
    period,
    currency: 'KRW',
    unit: 'item',
    populationId: 'demo-local',
    capacity: null,
    costLines: [],
  }
  const pool = { ...poolValue, payloadHash: computeInvestmentRevisionHash(poolValue) }
  const contractValue: CommercialContractRevision = {
    ...meta(),
    name: '합성 계약 가정',
    counterparty: '시연 공급자',
    status: 'hypothesis',
    currency: 'KRW',
    effectivePeriod: period,
    publicPriceReleaseId: null,
    executedAt: null,
    renewalNoticeAt: null,
    renewalNoticeTimeZone: null,
    termination: 'unknown',
    recognitionPolicyRevisionId: null,
    paymentEvents: [],
    evidence: [
      {
        scope: 'public',
        dataType: 'synthetic_fixture',
        revisionId: 'demo-contract-v1',
        applicabilityRevisionId: 'demo-contract-applicability-v1',
      },
    ],
  }
  const contract = { ...contractValue, payloadHash: computeInvestmentRevisionHash(contractValue) }
  const portfolioValue: PortfolioRevision = {
    ...meta(),
    name: '합성 조합',
    purpose: '권한 회수 교차검증',
    period,
    currency: 'KRW',
    baselineRevisionId: null,
    choices: [],
    selectedChoiceIds: [],
    resourcePoolRevisionIds: [pool.id],
    constraints: [],
  }
  const portfolio = {
    ...portfolioValue,
    payloadHash: computeInvestmentRevisionHash(portfolioValue),
  }
  const identity = (id: string) => ({
    ...scope,
    id,
    currentRevisionId: null,
    generation: 0,
    createdAt: time,
    updatedAt: time,
    createdBy: USER_ID,
    archivedAt: null,
  })
  await unitOfWork.writeSnapshot(async (tx) => {
    await tx.resources.insert(identity(pool.entityId))
    expect(
      await tx.resources.saveRevision(scope, {
        revision: pool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    await tx.commercialContracts.insert(identity(contract.entityId))
    expect(
      await tx.commercialContracts.saveRevision(scope, {
        revision: contract,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    await tx.portfolios.insert(identity(portfolio.entityId))
    expect(
      await tx.portfolios.saveRevision(scope, {
        revision: portfolio,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
  })
  const target: DecisionTargetInputDto =
    kind === 'resource'
      ? { type: kind, resourceId: pool.entityId, resourceRevisionId: pool.id }
      : kind === 'contract'
        ? { type: kind, contractId: contract.entityId, contractRevisionId: contract.id }
        : { type: kind, portfolioId: portfolio.entityId, portfolioRevisionId: portfolio.id }
  const fields: DecisionCaseFieldsDto = {
    name: '합성 고정 안건',
    purpose: '현재 자료 권한 검증',
    decisionType: kind,
    ownerRole: '시연 검토',
    targets: [target],
    period,
    currency: 'KRW',
    costBasis: 'period_cost',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    baselineKey: 'baseline',
    candidates: ['baseline', 'change'].map((key) => ({
      key,
      name: key,
      changeType: 'api',
      period,
      costCoverage: 'unknown',
      missingCostFields: ['boundary'],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      components: [
        {
          target,
          execution: null,
          period,
          humanMinutes: null,
          costLines: [
            {
              economicEventKey: key,
              sourceLineKey: key,
              recognitionBasis: 'period_cost',
              period,
              inclusion: 'included',
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost: { status: 'calculated', value: { amount: '9876543', currency: 'KRW' } },
            },
          ],
        },
      ],
      assumptions: [],
      evidence: [],
    })),
  }
  const routes = createEnterpriseDecisionRoutes({
    ...f.deps,
    unitOfWork,
    idempotency: { ...f.deps.idempotency, unitOfWork },
    requestNow: () => new Date(time),
    capabilities: enterpriseCapabilities({ decisions: true, decision_evaluations: true }),
  })
  return {
    routes,
    fields,
    create: (key = randomUUID()) =>
      callRoute(routes.casesCreate, f.request(path, 'POST', { dataMode: 'demo', ...fields }, key), {
        organizationId: ORG_ID,
      }),
  }
}
async function role(value: 'viewer' | 'editor' | 'admin') {
  await f.database.client.query(
    'update memberships set roles=array[$3]::text[] where organization_id=$1 and user_id=$2',
    [ORG_ID, USER_ID, value],
  )
}
describe('외부 안건 대상의 현재 자료 권한', () => {
  it.each<Kind>(['resource', 'contract', 'portfolio'])(
    '%s 조회와 성공 재전송은 현재 권리를 검사하고 원문을 보존한다',
    async (kind) => {
      const r = await ready(kind)
      const key = randomUUID()
      const created = await r.create(key)
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      const view = created.body as DecisionCaseViewDto
      const get = () =>
        callRoute(r.routes.caseRead, f.request(`${path}/${view.decisionCase.id}?dataMode=demo`), {
          organizationId: ORG_ID,
          caseId: view.decisionCase.id,
        })
      expect(await get()).toMatchObject({ status: 200, body: view })
      const before = (
        await f.database.client.query(
          'select payload::text as text from enterprise_decision_case_revisions order by id',
        )
      ).rows
      await role('viewer')
      const denied = await get()
      expect(denied.status).toBe(403)
      expect(JSON.stringify(denied.body)).not.toContain('9876543')
      await role('editor')
      expect((await r.create(key)).status).toBe(403)
      await role('admin')
      expect(await r.create(key)).toMatchObject({ status: 201, body: view })
      expect(
        (
          await f.database.client.query(
            'select payload::text as text from enterprise_decision_case_revisions order by id',
          )
        ).rows,
      ).toEqual(before)
      expect(
        (
          await f.database.client.query(
            'select count(*)::int as count from enterprise_decision_cases',
          )
        ).rows,
      ).toEqual([{ count: 1 }])
      expect(
        (
          await f.database.client.query(
            'select count(*)::int as count from audit_events where action=$1',
            ['enterprise.decision_case.created'],
          )
        ).rows,
      ).toEqual([{ count: 1 }])
    },
  )
  it.each<Kind>(['resource', 'contract', 'portfolio'])(
    '%s 생성은 editor의 캐시 admin 자격으로 자료 읽기를 우회하지 못한다',
    async (kind) => {
      const r = await ready(kind)
      await role('editor')
      const denied = await r.create()
      expect(denied.status).toBe(403)
      expect(JSON.stringify(denied.body)).not.toContain('9876543')
      expect(
        (
          await f.database.client.query(
            'select count(*)::int as count from enterprise_decision_cases',
          )
        ).rows,
      ).toEqual([{ count: 0 }])
      expect(
        (await f.database.client.query('select count(*)::int as count from audit_events')).rows,
      ).toEqual([{ count: 0 }])
    },
  )
})
