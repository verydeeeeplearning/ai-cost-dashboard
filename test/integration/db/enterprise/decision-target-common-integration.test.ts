import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import {
  expectedMigrations,
  APPLIED_MIGRATIONS_QUERY,
  type AppliedMigrationRow,
} from '@/infrastructure/db/migrate'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { computeDecisionCaseRevisionHash } from '@/infrastructure/persistence/decision-case-schema'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import { caseRevision } from '../../../unit/domain/enterprise/decision-fixtures'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'

let database: TestDatabase
afterEach(async () => database?.close())
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const time = '2026-10-07T00:00:00Z'
async function ready() {
  database = await createTestDatabase()
  await seedPlatformIdentity(database)
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(database.db)
  const value: ResourcePoolRevision = {
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
    name: '합성 자원',
    lifecycle: 'planned',
    kind: 'software',
    period: caseRevision.period,
    currency: 'KRW',
    unit: 'item',
    populationId: 'synthetic-local',
    capacity: null,
    costLines: [],
  }
  const pool = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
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
  const target = {
    ...scope,
    type: 'resource' as const,
    resourceId: pool.entityId,
    resourceRevisionId: pool.id,
  }
  const draft = {
    ...caseRevision,
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    createdAt: time,
    createdBy: USER_ID,
    targets: [target],
    state: 'draft' as const,
    baselineAlternativeRevisionId: null,
    alternativeRevisionIds: [],
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
  }
  const fixed = { ...draft, payloadHash: computeDecisionCaseRevisionHash(draft) }
  await unitOfWork.writeSnapshot(async (tx) => {
    await tx.resources.insert(identity(pool.entityId))
    expect(
      await tx.resources.saveRevision(scope, {
        revision: pool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    await tx.cases.insert(identity(fixed.entityId))
    expect(
      await tx.cases.saveRevision(scope, {
        caseId: fixed.entityId,
        revision: fixed,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    expect(await tx.decisionTargets!.readRevision(scope, target)).toEqual({
      type: 'resource',
      revision: pool,
    })
  })
  return { unitOfWork, pool, fixed, target }
}
describe('정식 0035와 공통 고정 대상 reader', () => {
  it('정식 이행 해시와 같은 tx의 외부 링크를 읽고 scope를 격리한다', async () => {
    const f = await ready()
    const applied = await database.client.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)
    expect(applied.rows.map((r) => ({ hash: r.hash, when: Number(r.created_at) }))).toEqual(
      expectedMigrations().map((r) => ({ hash: r.hash, when: r.when })),
    )
    expect(expectedMigrations().some((r) => r.tag === '0035_enterprise-decision-targets')).toBe(
      true,
    )
    const before = await database.client.query('select count(*)::int as count from audit_events')
    await f.unitOfWork.readSnapshot(async (tx) => {
      expect(await tx.decisionTargets!.readRevision(scope, f.target)).toEqual({
        type: 'resource',
        revision: f.pool,
      })
      expect(await tx.cases.getRevision(scope, f.fixed.id)).toEqual(f.fixed)
      expect(
        await tx.decisionTargets!.readRevision(
          { ...scope, organizationId: SECOND_ORG_ID },
          f.target,
        ),
      ).toBeNull()
      expect(
        await tx.decisionTargets!.readRevision({ ...scope, dataMode: 'customer' }, f.target),
      ).toBeNull()
      expect('audit' in tx).toBe(false)
    })
    expect(await database.client.query('select count(*)::int as count from audit_events')).toEqual(
      before,
    )
  })
  it('암호화 복원도 정식 typed 링크와 strict case reader를 대사한다', async () => {
    const f = await ready()
    const passphrase = 'synthetic-local-decision-target-2026'
    const bytes = await createPgliteBackup(database.client, passphrase)
    const restored = await restoreBackup(bytes, passphrase)
    expect(
      restored.tables.some(
        (t) => t.name === 'enterprise_decision_case_external_targets' && t.count === 1,
      ),
    ).toBe(true)
    expect(
      await f.unitOfWork.readSnapshot((tx) => tx.cases.getRevision(scope, f.fixed.id)),
    ).toEqual(f.fixed)
  })
})
