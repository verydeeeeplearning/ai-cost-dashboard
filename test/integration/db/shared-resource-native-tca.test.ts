import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { createHash } from 'node:crypto'
import { migratePglite } from '@/infrastructure/db/migrate'
import { DrizzleSharedResourceAllocationReader } from '@/infrastructure/db/repositories/tca-shared-resource-allocation-reader'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { DrizzleCostLedgerStore } from '@/infrastructure/db/repositories/tca-ledger-store'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { materializeSharedResourceCostLine } from '@/application/tca/shared-resource-allocation-source'
import { reconcileSharedResourceAllocation } from '@/domain/tca/shared-resource-allocation'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  sharedFixture,
  sharedId,
  sharedScope,
} from '../../support/shared-resource-allocation-fixture'

const client = new PGlite(),
  db = drizzle({ client }),
  fixed = sharedFixture()
const identity = (value: EnterpriseRevision) => ({
  ...sharedScope,
  id: value.entityId,
  currentRevisionId: null,
  generation: 0,
  createdAt: value.createdAt,
  updatedAt: value.createdAt,
  createdBy: value.createdBy,
  archivedAt: null,
})
beforeAll(async () => {
  await client.waitReady
  await migratePglite(db)
  await client.query(
    `insert into users (id,clerk_user_id,email,display_name) values ($1,'shared-synthetic','shared@example.com','합성 관리자')`,
    [sharedId(2)],
  )
  await client.query(
    `insert into organizations (id,name,kind,created_by) values ($1,'합성 공유 시험','team',$2)`,
    [sharedScope.organizationId, sharedId(2)],
  )
  await db.transaction(async (tx) => {
    const services = new DrizzleBusinessServiceRepository(tx, true),
      resources = new DrizzleEnterpriseResourceRepository(tx, true)
    for (const s of fixed.services) {
      await services.insert(identity(s))
      expect(
        await services.saveRevision(sharedScope, {
          serviceId: s.entityId,
          revision: { ...s, payloadHash: computeInvestmentRevisionHash(s) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    }
    const pool = { ...fixed.pool, payloadHash: computeInvestmentRevisionHash(fixed.pool) }
    await resources.insert(identity(pool))
    expect(
      await resources.saveRevision(sharedScope, {
        revision: pool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    const allocation = {
      ...fixed.allocation,
      payloadHash: computeInvestmentRevisionHash(fixed.allocation),
    }
    await resources.insertAllocation(identity(allocation), allocation)
    expect(
      await resources.saveAllocationRevision(sharedScope, {
        revision: allocation,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
  })
})
afterAll(async () => client.close())
describe('최신 공식 SQL 메모리 DB에서 공유 자원 strict reader', () => {
  it('고정 자원·배부·두 업무를 실제 typed 저장소로 복원하고 원금·미배분을 보존한다', async () => {
    const chain = await new DrizzleSharedResourceAllocationReader(db).read(
      sharedScope,
      fixed.allocation.id,
    )
    expect(chain).not.toBeNull()
    const value = reconcileSharedResourceAllocation(chain!)
    expect(value.original.status === 'calculated' && value.original.value.amount.toString()).toBe(
      '2000000',
    )
    expect(
      value.unallocated.status === 'calculated' && value.unallocated.value.amount.toString(),
    ).toBe('200000')
    expect(
      await new DrizzleSharedResourceAllocationReader(db).read(
        { ...sharedScope, organizationId: sharedId(99) },
        fixed.allocation.id,
      ),
    ).toBeNull()
    expect(
      await new DrizzleSharedResourceAllocationReader(db).read(
        { ...sharedScope, dataMode: 'customer' },
        fixed.allocation.id,
      ),
    ).toBeNull()
  })
  it('애플리케이션 생성 hash와 native 엄격 schema hash가 일치한다', async () => {
    const chain = (await new DrizzleSharedResourceAllocationReader(db).read(
      sharedScope,
      fixed.allocation.id,
    ))!
    const line = await materializeSharedResourceCostLine(
      chain,
      fixed.boundary,
      {
        ...fixed.boundary,
        id: sharedId(70),
        entityId: sharedId(71),
        createdAt: '2026-10-09T00:00:00Z',
      },
      { sha256Hex: async (v) => createHash('sha256').update(v).digest('hex') },
    )
    expect(line.payloadHash).toBe(computeTcaRevisionHash(line))
    expect(
      await enterpriseRevisionHash(line, {
        sha256Hex: async (v) => createHash('sha256').update(v).digest('hex'),
      }),
    ).toBe(line.payloadHash)
  })
  it('존재하지 않는 고정 정책은 native 저장 성공으로 확대하지 않는다', async () => {
    const input = { ...fixed.boundary, allocationPolicyRevisionId: sharedId(999) }
    const boundary = { ...input, payloadHash: computeTcaRevisionHash(input) }
    await expect(
      db.transaction((tx) => new DrizzleCostLedgerStore(tx, true).insertBoundaryRevision(boundary)),
    ).rejects.toBeInstanceOf(PlatformError)
    expect(
      (await client.query<{ n: number }>('select count(*)::int as n from tca_boundary_revisions'))
        .rows[0]!.n,
    ).toBe(0)
  })
})
