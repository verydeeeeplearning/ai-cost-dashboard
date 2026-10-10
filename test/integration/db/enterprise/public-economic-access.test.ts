import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity } from '../../../support/platform-db'
import {
  evidenceAvailable,
  evidenceIdentity,
  evidenceRights,
  evidenceSource,
  evidenceId,
  fixedEvidenceRevision,
} from '../../../support/enterprise-evidence'

const context = { scope: 'public' as const },
  at = '2026-10-10T00:00:00.000Z'
const source = fixedEvidenceRevision({
  ...evidenceSource,
  context,
  sourceKind: 'official_price' as const,
  sourceLocation: 'https://fixture.invalid/public-rate',
  accessMethod: 'link' as const,
})
const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind })
const available = fixedEvidenceRevision({ ...evidenceAvailable, context })
const metadata: PublicEconomicReferenceMetadata = {
  kind: 'gpu_price',
  revisionId: 'sql-fixture/1',
  itemId: 'gpu-row',
  sourceRevisionId: source.id,
  sourceKind: source.sourceKind,
  publisher: source.publisher,
  sourceLocation: source.sourceLocation,
  timestamps: { retrievedAt: at, observedAt: null, publishedAt: null },
  effectivePeriod: {
    start: '2026-10-01T00:00:00.000Z',
    end: '2026-11-01T00:00:00.000Z',
    timeZone: 'UTC',
  },
  sourcePeriod: null,
  normalizedHash: 'a'.repeat(64),
  rawBytesHash: null,
  parserVersion: 'fixture/1',
  unit: 'gpu_hour',
  currency: 'USD',
  syntheticDependency: false,
  coverage: 'partial',
  missingScope: ['시험용 metadata이며 실제 공개 가격이 아닙니다.'],
  conditions: {
    hardwareId: 'h100',
    provider: 'fixture',
    region: 'kr-test',
    pricingCondition: 'on_demand',
    gpusPerUnit: '1',
  },
}
const request = { kind: metadata.kind, revisionId: metadata.revisionId, itemId: metadata.itemId }
const usage = {
  purpose: 'cost_estimate' as const,
  period: metadata.effectivePeriod!,
  expectedUnit: 'gpu_hour',
  expectedCurrency: 'USD',
  conditions: { region: 'kr-test' },
  temporalPolicy: 'effective_period' as const,
  use: 'internal_report' as const,
}

describe('기존 공개 출처의 현재 권리를 사용하는 경제 참조 검사', () => {
  let db: TestDatabase, uow: DrizzleEnterpriseUnitOfWork, access: ReadPublicEconomicAccess
  const write = <T>(work: (repo: DrizzleEnterpriseEvidenceRepository) => Promise<T>) =>
    db.db.transaction((tx) =>
      work(new DrizzleEnterpriseEvidenceRepository(tx as unknown as PlatformDatabase, true)),
    )
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
    access = new ReadPublicEconomicAccess(uow)
    await write(async (repo) => {
      await repo.insertSource({ ...evidenceIdentity, context })
      await repo.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveRightsRevision(context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveSourceState(context, {
        revision: available,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
  })
  afterAll(async () => {
    await db?.close()
  })
  const inspector = () =>
    new InspectPublicEconomicReference({
      reader: { list: async () => [], readFixed: async () => metadata },
      access,
      clock: { now: () => at },
    })
  it('새 권리 테이블 없이 기존 공개 출처·권리 개정을 읽는다', async () => {
    expect((await inspector().execute(request, usage)).assessment).toMatchObject({
      status: 'usable_estimate',
      canEstimate: true,
      customerFactsConfirmed: false,
    })
    expect((await access.readCurrent({ ...metadata, sourceRevisionId: null })).rights).toBeNull()
  })
  it('다른 출처의 URL·발행자를 같은 권리로 승인하지 않는다', async () => {
    await expect(
      access.readCurrent({ ...metadata, sourceLocation: 'https://different.invalid/public-rate' }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      access.readCurrent({ ...metadata, publisher: '다른 발행자' }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('조회 중 철회하면 현재 제한만 바꾸고 고정 metadata와 이전 상태를 보존한다', async () => {
    const original = access.readCurrent.bind(access),
      before = JSON.stringify(metadata)
    vi.spyOn(access, 'readCurrent').mockImplementationOnce(async (value) => {
      const prior = await original(value)
      await write((repo) =>
        repo.saveSourceState(context, {
          revision: fixedEvidenceRevision({
            ...available,
            id: evidenceId(2199),
            revisionNo: 2,
            parentRevisionId: available.id,
            state: 'withdrawn',
            reasonCode: 'FIXTURE_WITHDRAWN',
            createdAt: at,
          }),
          expectedRevisionId: available.id,
          expectedGeneration: 1,
        }),
      )
      return prior
    })
    const result = await inspector().execute(request, usage)
    expect(result.assessment).toMatchObject({ status: 'unavailable', canEstimate: false })
    expect(result.assessment.reasons).toContain('SOURCE_WITHDRAWN')
    expect(JSON.stringify(metadata)).toBe(before)
    expect(
      (await uow.readSnapshot((tx) => tx.evidence.getSourceState(context, available.id)))!.state,
    ).toBe('available')
  })
})
