import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'
import { evidenceContext, evidenceIdentity } from '../../../support/enterprise-evidence'

describe('전사 투자·근거의 공통 snapshot 연결', () => {
  let database: TestDatabase
  const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
  const time = '2026-10-07T00:00:00Z'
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
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })
  afterEach(async () => database.close())

  it('읽기 snapshot은 투자·근거의 조회만 제공하고 변경·잠금 메서드를 노출하지 않는다', async () => {
    await new DrizzleEnterpriseUnitOfWork(database.db).readSnapshot(async (tx) => {
      for (const key of [
        'resources',
        'allocations',
        'commercialContracts',
        'portfolios',
        'budgetLinks',
        'baselineMappings',
        'investmentPlans',
        'evidence',
      ]) {
        expect(tx).toHaveProperty(key)
        const repository = (tx as unknown as Record<string, Record<string, unknown>>)[key]!
        expect(
          Object.keys(repository).some((name) =>
            /^(insert|save|append|register|lock|replace|split)/.test(name),
          ),
        ).toBe(false)
      }
      expect('evidenceAccess' in tx).toBe(false)
      expect(await tx.resources.getById(scope, randomUUID())).toBeNull()
      expect(await tx.portfolios.getById(scope, randomUUID())).toBeNull()
      expect(await tx.investmentPlans.getCapitalPlan(scope, randomUUID())).toBeNull()
      expect(await tx.investmentPlans.getConsumption(scope, randomUUID())).toBeNull()
      expect(await tx.evidence.getSource(evidenceContext, evidenceIdentity.id)).toBeNull()
    })
  })

  it('자원·투자·근거의 변경을 같은 transaction으로 저장하고 실패하면 함께 되돌린다', async () => {
    const resourceId = randomUUID()
    const portfolioId = randomUUID()
    const work = new DrizzleEnterpriseUnitOfWork(database.db)
    await expect(
      work.writeSnapshot(async (tx) => {
        await tx.resources.insert(identity(resourceId))
        await tx.portfolios.insert(identity(portfolioId))
        await tx.evidence.insertSource(evidenceIdentity)
        throw new Error('공통 저장 후 실패')
      }),
    ).rejects.toThrow('공통 저장 후 실패')
    await work.readSnapshot(async (tx) => {
      expect(await tx.resources.getById(scope, resourceId)).toBeNull()
      expect(await tx.portfolios.getById(scope, portfolioId)).toBeNull()
      expect(await tx.evidence.getSource(evidenceContext, evidenceIdentity.id)).toBeNull()
    })
    await work.writeSnapshot(async (tx) => {
      await tx.resources.insert(identity(resourceId))
      await tx.portfolios.insert(identity(portfolioId))
      await tx.evidence.insertSource(evidenceIdentity)
    })
    await work.readSnapshot(async (tx) => {
      expect(await tx.resources.getById(scope, resourceId)).toMatchObject({
        id: resourceId,
        ...scope,
      })
      expect(await tx.portfolios.getById(scope, portfolioId)).toMatchObject({
        id: portfolioId,
        ...scope,
      })
      expect(await tx.evidence.getSource(evidenceContext, evidenceIdentity.id)).toMatchObject({
        id: evidenceIdentity.id,
        context: evidenceContext,
      })
    })
  })
})
