import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  uid,
  metadata,
  decisionPeriod,
  serviceRevision,
} from '../../../unit/domain/enterprise/decision-fixtures'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'

const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const time = '2026-10-07T00:00:00Z'
const identity = {
  ...scope,
  id: uid(701),
  currentRevisionId: null,
  generation: 0,
  createdAt: time,
  updatedAt: time,
  createdBy: USER_ID,
  archivedAt: null,
}
const pool = () => {
  const value = {
    ...scope,
    ...metadata(700, 701),
    createdBy: USER_ID,
    name: '공통 지원',
    lifecycle: 'planned' as const,
    kind: 'support' as const,
    period: decisionPeriod,
    unit: 'person_minute' as const,
    populationId: 'support-1',
    capacity: null,
    currency: 'KRW',
    costLines: [],
  }
  return { ...value, payloadHash: computeInvestmentRevisionHash(value) }
}
describe('공유 자원 고정 DB', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })
  afterEach(async () => database?.close())
  const write = <T>(work: (repo: DrizzleEnterpriseResourceRepository) => Promise<T>) =>
    database.db.transaction((tx) =>
      work(new DrizzleEnterpriseResourceRepository(tx as unknown as PlatformDatabase, true)),
    )
  it('demo GPU 사용 mock은 가정·합성 표식을 보존해 저장하며 customer 실측으로 바꾸지 않는다', async () => {
    const demo = { ...scope, dataMode: 'demo' as const },
      value = { ...pool(), ...demo, unit: 'gpu_hour' as const, kind: 'gpu' as const },
      fixedPool = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    await database.db.transaction(async (tx) => {
      const services = new DrizzleBusinessServiceRepository(
          tx as unknown as PlatformDatabase,
          true,
        ),
        value = {
          ...serviceRevision,
          ...demo,
          createdBy: USER_ID,
          lifecycleState: 'proposed' as const,
          outcomeDefinitionRevisionIds: [],
          requirementRevisionId: null,
        }
      await services.insert({ ...identity, ...demo, id: uid(1) })
      await services.saveRevision(demo, {
        serviceId: uid(1),
        revision: { ...value, payloadHash: computeBusinessServiceRevisionHash(value) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const source = {
      ...demo,
      id: uid(999),
      poolRevisionId: uid(700),
      serviceId: uid(1),
      serviceRevisionId: uid(2),
      kind: 'actual' as const,
      quantity: {
        value: '40',
        unit: 'gpu_hour' as const,
        period: decisionPeriod,
        populationId: 'support-1',
      },
      measurementDatasetRevisionId: null,
      datumBasis: 'assumed' as const,
      completeness: 'complete' as const,
      syntheticDependency: true,
      evidence: [
        {
          scope: 'public' as const,
          dataType: 'synthetic_fixture' as const,
          revisionId: 'mock-gpu-usage-v1',
          applicabilityRevisionId: 'mock-usage-policy-v1',
        },
      ],
    }
    const usage = {
      ...demo,
      ...metadata(720, 721),
      createdBy: USER_ID,
      poolRevisionId: uid(700),
      serviceRevisionId: uid(2),
      sourceUsageId: source.id,
      kind: source.kind,
      quantity: source.quantity,
    }
    await write(async (repo) => {
      await repo.insert({ ...identity, ...demo })
      await repo.saveRevision(demo, {
        revision: fixedPool,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.registerUsageSource(source)
      await repo.saveUsageRevision(demo, {
        ...usage,
        payloadHash: computeInvestmentRevisionHash(usage),
      })
    })
    const repo = new DrizzleEnterpriseResourceRepository(database.db)
    expect(await repo.getUsageSource(demo, source.id)).toMatchObject({
      datumBasis: 'assumed',
      syntheticDependency: true,
    })
    expect((await repo.getUsageRevision(demo, usage.id))?.quantity.value).toBe('40')
    expect(await repo.getUsageRevision(scope, usage.id)).toBeNull()
  })
  it('계획 자원의 고정 개정·모드·CAS를 보존하고 과거 원본 수정은 거부한다', async () => {
    await write(async (repository) => {
      await repository.insert(identity)
      expect(
        await repository.saveRevision(scope, {
          revision: pool(),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const repository = new DrizzleEnterpriseResourceRepository(database.db)
    expect(await repository.getRevision(scope, uid(700))).toEqual(pool())
    expect(
      await repository.getRevision({ ...scope, organizationId: SECOND_ORG_ID }, uid(700)),
    ).toBeNull()
    expect(await repository.getRevision({ ...scope, dataMode: 'demo' }, uid(700))).toBeNull()
    const next = { ...pool(), id: uid(702), revisionNo: 2, parentRevisionId: uid(700) }
    expect(
      await write((repo) =>
        repo.saveRevision(scope, {
          revision: { ...next, payloadHash: computeInvestmentRevisionHash(next) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    await expect(
      database.client.query(
        'update enterprise_resource_pool_revisions set currency=$1 where id=$2',
        ['USD', uid(700)],
      ),
    ).rejects.toThrow()
  })
  it('확인 안 된 source UUID로 실사용을 저장하지 않는다', async () => {
    await write(async (repository) => {
      await repository.insert(identity)
      await repository.saveRevision(scope, {
        revision: pool(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const value = {
      ...scope,
      ...metadata(710, 711),
      createdBy: USER_ID,
      poolRevisionId: uid(700),
      serviceRevisionId: uid(2),
      sourceUsageId: uid(999),
      kind: 'actual' as const,
      quantity: {
        value: '40',
        unit: 'person_minute' as const,
        period: decisionPeriod,
        populationId: 'support-1',
      },
    }
    await expect(
      write((repo) =>
        repo.saveUsageRevision(scope, {
          ...value,
          payloadHash: computeInvestmentRevisionHash(value),
        }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      (await database.client.query('select id from enterprise_resource_usage_revisions')).rows,
    ).toHaveLength(0)
  })
  it('합성 수요 receipt를 보존하며 가정을 실사용으로 승격하거나 같은 원천을 두 번 소비하지 않는다', async () => {
    await database.db.transaction(async (tx) => {
      const services = new DrizzleBusinessServiceRepository(
          tx as unknown as PlatformDatabase,
          true,
        ),
        value = {
          ...serviceRevision,
          ...scope,
          createdBy: USER_ID,
          lifecycleState: 'proposed' as const,
          outcomeDefinitionRevisionIds: [],
          requirementRevisionId: null,
        }
      await services.insert({ ...identity, id: uid(1) })
      await services.saveRevision(scope, {
        serviceId: uid(1),
        revision: { ...value, payloadHash: computeBusinessServiceRevisionHash(value) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const source = {
      ...scope,
      id: uid(999),
      poolRevisionId: uid(700),
      serviceId: uid(1),
      serviceRevisionId: uid(2),
      kind: 'demand' as const,
      quantity: {
        value: '40',
        unit: 'person_minute' as const,
        period: decisionPeriod,
        populationId: 'support-1',
      },
      measurementDatasetRevisionId: null,
      datumBasis: 'assumed' as const,
      completeness: 'complete' as const,
      syntheticDependency: true,
      evidence: [
        {
          scope: 'public' as const,
          dataType: 'synthetic_fixture' as const,
          revisionId: 'synthetic-demand-v1',
          applicabilityRevisionId: 'demand-policy-v1',
        },
      ],
    }
    const value = {
      ...scope,
      ...metadata(720, 721),
      createdBy: USER_ID,
      poolRevisionId: uid(700),
      serviceRevisionId: uid(2),
      sourceUsageId: source.id,
      kind: source.kind,
      quantity: source.quantity,
    }
    const fixed = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    await write(async (repo) => {
      await repo.insert(identity)
      await repo.saveRevision(scope, {
        revision: pool(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.registerUsageSource(source)
      await repo.saveUsageRevision(scope, fixed)
    })
    const repository = new DrizzleEnterpriseResourceRepository(database.db)
    expect(await repository.getUsageSource(scope, source.id)).toEqual(source)
    expect(await repository.getUsageRevision(scope, fixed.id)).toEqual(fixed)
    const actual = { ...value, id: uid(722), entityId: uid(723), kind: 'actual' as const }
    await expect(
      write((repo) =>
        repo.saveUsageRevision(scope, {
          ...actual,
          payloadHash: computeInvestmentRevisionHash(actual),
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const duplicate = { ...value, id: uid(724), entityId: uid(725) }
    await expect(
      write((repo) =>
        repo.saveUsageRevision(scope, {
          ...duplicate,
          payloadHash: computeInvestmentRevisionHash(duplicate),
        }),
      ),
    ).rejects.toThrow()
    expect(
      (await database.client.query('select id from enterprise_resource_usage_revisions')).rows,
    ).toHaveLength(1)
  })
})
