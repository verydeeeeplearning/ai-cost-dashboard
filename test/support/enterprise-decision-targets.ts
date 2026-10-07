import { randomUUID } from 'node:crypto'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { createInvestmentFixture } from './enterprise-investments'

/** 실제 격리 PGlite에 저장하는 합성 시연 자료이며 고객 실적·체결 자료가 아닙니다. */
export async function createDecisionTargetsFixture() {
  const fixture = await createInvestmentFixture('KRW', 'demo')
  const { scope, period, time, database } = fixture
  const ready = await database.client.query<{ ready: boolean }>(
    "select to_regclass('public.enterprise_decision_case_external_targets') is not null and to_regclass('public.enterprise_decision_component_external_targets') is not null as ready",
  )
  if (ready.rows[0]?.ready !== true) {
    await database.close()
    throw new Error('정식0035 고정 안건 대상 migration이 필요합니다.')
  }
  const metadata = () => ({
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: fixture.identity.createdBy,
  })
  const poolInput: ResourcePoolRevision = {
    ...metadata(),
    name: '합성 공유 자원',
    lifecycle: 'planned',
    kind: 'software',
    period,
    currency: 'KRW',
    unit: 'item',
    populationId: 'synthetic-capacity',
    capacity: null,
    costLines: [],
  }
  const pool = { ...poolInput, payloadHash: computeInvestmentRevisionHash(poolInput) }
  const contractInput: CommercialContractRevision = {
    ...metadata(),
    name: '합성 견적',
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
        applicabilityRevisionId: 'demo-target-v1',
      },
    ],
  }
  const contract = { ...contractInput, payloadHash: computeInvestmentRevisionHash(contractInput) }
  const identity = (entityId: string) => ({ ...fixture.identity, id: entityId })
  await database.db.transaction(async (raw) => {
    const db = raw as unknown as PlatformDatabase
    const resources = new DrizzleEnterpriseResourceRepository(db, true)
    await resources.insert(identity(pool.entityId))
    await resources.saveRevision(scope, {
      revision: pool,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const contracts = new DrizzleEnterpriseCommercialContractRepository(db, true)
    await contracts.insert(identity(contract.entityId))
    await contracts.saveRevision(scope, {
      revision: contract,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const portfolios = new DrizzleEnterprisePortfolioRepository(db, true)
    await portfolios.insert(fixture.identity)
    await portfolios.saveRevision(scope, {
      revision: fixture.portfolio,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
  })
  const reader = new DrizzleDecisionCaseRepository(database.db)
  const originalCase = (await reader.getRevision(scope, fixture.choice.caseRevisionId))!
  const originalAlternatives = await reader.listAlternativeRevisions(scope, originalCase.id)
  const targets: readonly DecisionTarget[] = [
    { ...scope, type: 'resource', resourceId: pool.entityId, resourceRevisionId: pool.id },
    { ...scope, type: 'contract', contractId: contract.entityId, contractRevisionId: contract.id },
    {
      ...scope,
      type: 'portfolio',
      portfolioId: fixture.portfolio.entityId,
      portfolioRevisionId: fixture.portfolio.id,
    },
  ]
  function proposal(selectedTargets: readonly DecisionTarget[] = targets) {
    const caseId = randomUUID(),
      revisionId = randomUUID()
    const alternatives = originalAlternatives.map((source) => {
      const value = {
        ...source,
        id: randomUUID(),
        entityId: randomUUID(),
        caseRevisionId: revisionId,
        components: selectedTargets.map((target) => ({
          ...source.components[0]!,
          id: randomUUID(),
          target,
        })),
      }
      return { ...value, payloadHash: computeAlternativeRevisionHash(value) }
    })
    const value = {
      ...originalCase,
      id: revisionId,
      entityId: caseId,
      targets: selectedTargets,
      baselineAlternativeRevisionId: alternatives[0]!.id,
      alternativeRevisionIds: alternatives.map((row) => row.id),
    }
    return {
      revision: { ...value, payloadHash: computeDecisionCaseRevisionHash(value) },
      alternatives,
    }
  }
  async function save(input = proposal()) {
    await database.db.transaction(async (raw) => {
      const cases = new DrizzleDecisionCaseRepository(raw as unknown as PlatformDatabase, true)
      await cases.insert(identity(input.revision.entityId))
      await cases.saveRevision(scope, {
        caseId: input.revision.entityId,
        revision: input.revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      for (const value of input.alternatives) await cases.saveAlternative(scope, value)
    })
    return input
  }
  return { ...fixture, pool, contract, targets, proposal, save, originalCase, originalAlternatives }
}
