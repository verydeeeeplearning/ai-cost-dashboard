import { randomUUID } from 'node:crypto'
import { USER_ID } from './platform-db'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { seedReviewContractFixture } from './enterprise-reviews'
import type { createV5FixedFixture } from './v5-fixed-format-fixture'

/** 공유 계약과 실제 typed repository로 추가 가족을 채운다. 모두 합성 demo 자료다. */
export async function seedV5InvestmentFamilies(
  f: Awaited<ReturnType<typeof createV5FixedFixture>>,
) {
  const contract = await seedReviewContractFixture(f)
  const identity = {
    ...f.scope,
    id: randomUUID(),
    currentRevisionId: null,
    generation: 0,
    createdAt: f.time,
    updatedAt: f.time,
    createdBy: USER_ID,
    archivedAt: null,
  }
  const input: ResourcePoolRevision = {
    ...f.scope,
    id: randomUUID(),
    entityId: identity.id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: f.time,
    createdBy: identity.createdBy,
    name: 'V5 합성 자원',
    lifecycle: 'planned',
    kind: 'gpu',
    period: f.period,
    unit: 'gpu_hour',
    populationId: 'v5-synthetic-pool',
    capacity: null,
    currency: 'KRW',
    costLines: [],
  }
  const pool = { ...input, payloadHash: computeInvestmentRevisionHash(input) }
  await f.writeUnitOfWork.writeSnapshot(async (tx) => {
    await tx.resources.insert(identity)
    if (
      !(await tx.resources.saveRevision(f.scope, {
        revision: pool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('V5 합성 자원 seed 충돌')
  })
  return { contract, pool }
}
