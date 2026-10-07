import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CapitalPlanRevision } from '@/domain/enterprise/investment-plan-revisions'
import { DrizzleEnterpriseInvestmentPlanRepository } from '@/infrastructure/db/repositories/enterprise-investment-plan-repository'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
  time = '2026-10-07T00:00:00Z',
  period = { start: '2026-10-01T00:00:00Z', end: '2027-10-01T00:00:00Z', timeZone: 'UTC' }
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'capital-synthetic-v1',
    applicabilityRevisionId: 'capital-synthetic-review-v1',
  },
]
const money = (amount: string) => Money.of(Decimal.parse(amount), 'KRW')
describe('소비·자본 typed 저장소와0029 격리 DB', () => {
  let db: TestDatabase
  beforeEach(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
  })
  afterEach(async () => db.close())
  const write = <T>(work: (repo: DrizzleEnterpriseInvestmentPlanRepository) => Promise<T>) =>
    db.db.transaction((tx) =>
      work(new DrizzleEnterpriseInvestmentPlanRepository(tx as unknown as PlatformDatabase, true)),
    )
  const fixture = () => {
    const id = randomUUID(),
      revisionId = randomUUID(),
      identity = {
        ...scope,
        id,
        currentRevisionId: null,
        generation: 0,
        createdAt: time,
        updatedAt: time,
        createdBy: USER_ID,
        archivedAt: null,
      }
    const value: CapitalPlanRevision = {
      ...scope,
      id: revisionId,
      entityId: id,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: time,
      createdBy: USER_ID,
      name: '가정 자본',
      plan: {
        ...scope,
        revision: { entityId: id, revisionId },
        kind: 'purchase',
        confidence: 'hypothesis',
        startsAt: period.start,
        purchasePrice: money('12000000'),
        lifeMonths: 36,
        residualValue: money('2400000'),
        monthlyOperatingCost: money('0'),
        evidence,
      },
      period,
      recognitionMonths: 12,
      managementPolicy: 'straight_line_management',
      payments: [],
      quotedSale: null,
    }
    return { identity, revision: { ...value, payloadHash: computeInvestmentRevisionHash(value) } }
  }
  it('읽기 저장은 금지하며 과거 개정·head CAS·scope 조회·DB 불변 trigger를 검증한다', async () => {
    const first = fixture(),
      reader = new DrizzleEnterpriseInvestmentPlanRepository(db.db)
    expect(() => reader.insertCapitalPlan(first.identity)).toThrow()
    await write(async (repo) => {
      await repo.insertCapitalPlan(first.identity)
      expect(
        await repo.saveCapitalRevision(scope, {
          revision: first.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const nextValue = {
      ...first.revision,
      id: randomUUID(),
      parentRevisionId: first.revision.id,
      revisionNo: 2,
      name: '정정 계획',
    }
    const next = {
      ...nextValue,
      plan: {
        ...nextValue.plan,
        revision: { entityId: first.identity.id, revisionId: nextValue.id },
      },
      payloadHash: '0'.repeat(64),
    }
    const revision = { ...next, payloadHash: computeInvestmentRevisionHash(next) }
    expect(
      await write((repo) =>
        repo.saveCapitalRevision(scope, {
          revision,
          expectedRevisionId: first.revision.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    expect((await reader.getCapitalRevision(scope, first.revision.id))?.name).toBe('가정 자본')
    expect((await reader.getCapitalPlan(scope, first.identity.id))?.generation).toBe(2)
    expect(
      await write((repo) =>
        repo.saveCapitalRevision(scope, {
          revision,
          expectedRevisionId: first.revision.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(false)
    expect(
      await reader.getCapitalRevision({ ...scope, dataMode: 'customer' }, revision.id),
    ).toBeNull()
    expect(
      await reader.getCapitalRevision({ ...scope, organizationId: SECOND_ORG_ID }, revision.id),
    ).toBeNull()
    await expect(
      db.db.execute(
        sql`update enterprise_capital_plan_revisions set payload='{}'::jsonb where id=${first.revision.id}`,
      ),
    ).rejects.toThrow()
    await expect(
      db.db.execute(
        sql`delete from enterprise_capital_plan_revisions where id=${first.revision.id}`,
      ),
    ).rejects.toThrow()
    await expect(db.db.execute(sql`truncate enterprise_capital_plan_revisions`)).rejects.toThrow()
  })
  it('잘못된 payload hash·기간·조직 근거는 삽입과 함께 rollback하며 실제 구매로 저장하지 않는다', async () => {
    for (const mutation of ['hash', 'period', 'evidence', 'confirmed'] as const) {
      const first = fixture()
      const value = {
        ...first.revision,
        ...(mutation === 'hash' ? { payloadHash: 'f'.repeat(64) } : {}),
        ...(mutation === 'period' ? { recognitionMonths: 36 } : {}),
        plan: {
          ...first.revision.plan,
          ...(mutation === 'confirmed' ? { confidence: 'confirmed' as const } : {}),
          ...(mutation === 'evidence'
            ? {
                evidence: [
                  {
                    scope: 'organization' as const,
                    ...scope,
                    dataType: 'organization_invoice' as const,
                    revisionId: randomUUID(),
                    applicabilityRevisionId: randomUUID(),
                  },
                ],
              }
            : {}),
        },
      }
      const revision =
        mutation === 'hash'
          ? value
          : { ...value, payloadHash: computeInvestmentRevisionHash(value) }
      await expect(
        write(async (repo) => {
          await repo.insertCapitalPlan(first.identity)
          await repo.saveCapitalRevision(scope, {
            revision,
            expectedRevisionId: null,
            expectedGeneration: 0,
          })
        }),
      ).rejects.toThrow()
      expect(
        await new DrizzleEnterpriseInvestmentPlanRepository(db.db).getCapitalPlan(
          scope,
          first.identity.id,
        ),
      ).toBeNull()
    }
  })
})
