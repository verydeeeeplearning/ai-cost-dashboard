import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  BillingApiPage,
  BillingConnectionRegistry,
} from '@/application/platform/ports/billing-connections'
import { CreateBillingConnection } from '@/application/platform/use-cases/billing/billing-connections'
import { SyncBillingRecords } from '@/application/platform/use-cases/billing/sync-billing-records'
import { billingRow as apiRow } from '@/infrastructure/billing/billing-api-support'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleBillingRepository } from '@/infrastructure/db/repositories/billing-repository'
import { billingRow, seedBillingImport } from '../../support/billing-db'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const passphrase = 'local backup test passphrase only 2026'

describe('실적 자료의 백업과 격리 복원(2C 7-10, Test 7.28)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })
  afterEach(async () => database.close())

  const withRecords = async (overrides: Parameters<typeof seedBillingImport>[2] = {}) => {
    const stored = await seedBillingImport(database, ORG_ID, overrides)
    await new DrizzleBillingRepository(database.db).insertRecords([
      billingRow(stored.id, ORG_ID, 1),
      billingRow(stored.id, ORG_ID, 2, { periodStart: '2026-09-02', periodEnd: '2026-09-03' }),
    ])
    return stored
  }

  it('실적 배치·행·원문 바이트를 백업에 포함하고, 복원한 원문 근거의 해시와 배치의 파일 해시가 같은지 확인한다', async () => {
    // Arrange
    const stored = await withRecords()

    // Act
    const archive = await createPgliteBackup(database.client, passphrase)
    const payload = decryptBackup(archive, passphrase)
    const snapshot = await restoreBackup(archive, passphrase)

    // Assert
    const count = (name: string) => snapshot.tables.find((table) => table.name === name)?.count
    expect(count('billing_imports')).toBe(1)
    expect(count('billing_records')).toBe(2)
    expect(count('source_evidence')).toBe(1)
    expect(payload.sql).toContain(stored.fileHash)
    expect(snapshot).toEqual(payload.snapshot)
  })

  it('API 수집 배치는 쪽별 원문 해시를 쪽 순서대로 이은 파일 해시로 복원 확인을 통과한다', async () => {
    // Arrange
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    const ids = new CryptoIdGenerator()
    const registry: BillingConnectionRegistry = {
      find: (alias) => ({
        alias,
        organizationId: ORG_ID,
        provider: 'openai',
        externalAccountId: 'org-acme',
        allowedDimensions: ['project_id'],
        credentialConfigured: true,
      }),
      liveSyncAllowed: () => true,
    }
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'request-restore',
      now: new Date('2026-10-01T03:00:00.000Z'),
    }
    const connection = await new CreateBillingConnection({ unitOfWork, registry, ids }).execute(
      context,
      ORG_ID,
      { alias: 'acme-openai', externalAccountId: 'org-acme', allowedDimensions: ['project_id'] },
    )
    const page = (day: string, next: string, cursor: string | null): BillingApiPage => ({
      evidenceUrl: 'https://api.openai.com/v1/organization/costs',
      bytes: new TextEncoder().encode(`{"day":"${day}"}`),
      observedAt: context.now,
      metadata: { contentType: 'application/json' },
      nextPage: cursor,
      rows: [
        apiRow(1, {
          externalAccountId: 'org-acme',
          periodStart: day,
          periodEnd: next,
          recordKind: 'cost',
          sourceRecordId: `${day}|proj_a`,
          costKind: 'reported_cost',
          component: 'charge',
          amount: '1.5',
          currency: 'USD',
        }),
      ],
    })
    const pages = [page('2026-09-28', '2026-09-29', 'next'), page('2026-09-29', '2026-09-30', null)]
    let index = 0
    await new SyncBillingRecords({
      unitOfWork,
      registry,
      ids,
      hasher: new Sha256Hasher(),
      connectors: {
        openai: { fetchPage: async () => pages[index++]! },
        anthropic: { fetchPage: async () => pages[index++]! },
      },
    }).execute(context, connection.id, {
      start: '2026-09-28',
      end: '2026-09-30',
      recordKind: 'cost',
      expectedVersion: 1,
    })

    // Act
    const snapshot = await restoreBackup(
      await createPgliteBackup(database.client, passphrase),
      passphrase,
    )

    // Assert
    expect(snapshot.tables.find((table) => table.name === 'source_evidence')?.count).toBe(2)
  })

  it('CSV 배치의 파일 해시가 원문 근거와 다르거나, 배치에 원문 근거가 없으면 복원 확인이 실패한다', async () => {
    // Arrange
    await withRecords({ fileHash: '0'.repeat(64) })
    const mismatched = await createPgliteBackup(database.client, passphrase)
    await database.close()
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    await withRecords({ evidenceId: null })
    const missing = await createPgliteBackup(database.client, passphrase)

    // Act and Assert
    await expect(restoreBackup(mismatched, passphrase)).rejects.toThrow(
      '복원한 실적 배치의 원문 해시가 근거와 다르다.',
    )
    await expect(restoreBackup(missing, passphrase)).rejects.toThrow(
      '원문 근거가 없는 실적 배치가 있다.',
    )
  })
})
