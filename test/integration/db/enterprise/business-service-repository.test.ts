import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import {
  computeBusinessServiceRevisionHash,
  computeServiceWorkloadBindingHash,
} from '@/infrastructure/persistence/business-service-schema'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { BusinessService, BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type {
  ExistingProjectWorkload,
  ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  PROJECT_ID,
  SCENARIO_ID,
  REVISION_ID,
  seedProjectFoundation,
} from '../../../support/platform-project-db'
import { syntheticScenario } from '../../../support/application'

const id = '00000000-0000-4000-8000-000000000901'
const revisionId = '00000000-0000-4000-8000-000000000902'
const nextId = '00000000-0000-4000-8000-000000000903'
const workloadId = '00000000-0000-4000-8000-000000000904'
const bindingId = '00000000-0000-4000-8000-000000000905'
const bindingRevisionId = '00000000-0000-4000-8000-000000000906'
const time = '2026-10-07T00:00:00.000Z'
const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const service: BusinessService = {
  ...scope,
  id,
  currentRevisionId: null,
  generation: 0,
  createdAt: time,
  updatedAt: time,
  createdBy: USER_ID,
  archivedAt: null,
}
function revision(change: Partial<BusinessServiceRevision> = {}): BusinessServiceRevision {
  const value: BusinessServiceRevision = {
    ...scope,
    id: revisionId,
    entityId: id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
    name: '문의 응대',
    purpose: '초안 검토 지원',
    ownerRole: '상담 운영',
    organizationalUnitId: null,
    consumerScope: '상담원',
    lifecycleState: 'proposed',
    effectivePeriod: {
      start: '2026-10-01T00:00:00Z',
      end: '2027-01-01T00:00:00Z',
      timeZone: 'Asia/Seoul',
    },
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
    ...change,
  }
  return { ...value, payloadHash: computeBusinessServiceRevisionHash(value) }
}
const source: ExistingProjectWorkload = {
  ...scope,
  projectId: PROJECT_ID,
  projectWorkloadId: workloadId,
  scenarioRevisionId: REVISION_ID,
  templateWorkloadId: 'chat',
  quantity: {
    value: '100',
    unit: 'request',
    period: {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-11-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
    populationId: 'cohort-1',
  },
}
function binding(
  change: Partial<ServiceWorkloadBindingRevision> = {},
): ServiceWorkloadBindingRevision {
  const value: ServiceWorkloadBindingRevision = {
    ...scope,
    id: bindingRevisionId,
    entityId: bindingId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
    projectId: PROJECT_ID,
    projectWorkloadId: workloadId,
    scenarioRevisionId: REVISION_ID,
    templateWorkloadId: 'chat',
    sourceQuantity: source.quantity,
    splitPolicyRevisionId: null,
    allocations: [
      { ...scope, serviceId: id, serviceRevisionId: revisionId, quantity: '100', share: '1' },
    ],
    unallocatedQuantity: '0',
    unallocatedShare: '0',
    evidence: [
      {
        scope: 'public',
        dataType: 'user_assumption',
        revisionId: 'manual-map-v1',
        applicabilityRevisionId: 'mapping-applicability-v1',
      },
    ],
    ...change,
  }
  return { ...value, payloadHash: computeServiceWorkloadBindingHash(value) }
}

describe('전사 업무 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database?.close())
  const write = <T>(work: (repo: DrizzleBusinessServiceRepository) => Promise<T>) =>
    database.db.transaction((tx) =>
      work(new DrizzleBusinessServiceRepository(tx as unknown as PlatformDatabase, true)),
    )
  const seed = async () =>
    write(async (repo) => {
      await repo.insert(service)
      return repo.saveRevision(scope, {
        serviceId: id,
        revision: revision(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
  const map = async () => {
    const input = syntheticScenario({ releaseId: 'release-one' })
    const hash = createHash('sha256').update(canonicalJson(input)).digest('hex')
    await database.client.query(
      `insert into scenario_revisions (id,organization_id,scenario_id,number,input,input_schema_version,input_hash,input_size_bytes,reference_release_id,note,assumptions,source,created_by,request_id)
      values ($1,$2,$3,1,$4::jsonb,3,$5,$6,'release-one','','{"owner":"","memo":"","openItems":[]}'::jsonb,'editor',$7,'mapping-test')`,
      [
        REVISION_ID,
        ORG_ID,
        SCENARIO_ID,
        JSON.stringify(input),
        hash,
        Buffer.byteLength(JSON.stringify(input)),
        USER_ID,
      ],
    )
    await write(async (repo) => {
      await repo.registerProjectWorkload(source)
      await repo.insertWorkloadBinding({
        ...service,
        id: bindingId,
        projectId: PROJECT_ID,
        projectWorkloadId: workloadId,
        scenarioRevisionId: REVISION_ID,
      })
    })
  }

  it('엄격한 업무 개정을 저장하고 동일한 typed payload와 hash로 읽는다', async () => {
    expect(await seed()).toBe(true)
    const repo = new DrizzleBusinessServiceRepository(database.db)
    expect(await repo.getRevision(scope, revisionId)).toEqual(revision())
    expect((await repo.getById(scope, id))?.generation).toBe(1)
    expect(await repo.listRevisions(scope, id, 10)).toEqual([revision()])
    expect(await repo.list(scope, { limit: 10 })).toHaveLength(1)
    expect(await repo.getById({ ...scope, organizationId: SECOND_ORG_ID }, id)).toBeNull()
    expect(await repo.getRevision({ ...scope, dataMode: 'demo' }, revisionId)).toBeNull()
  })
  it('stale CAS는 새 개정을 INSERT하지 않으며 정상 후속 저장은 head와 generation을 함께 바꾼다', async () => {
    await seed()
    const next = revision({
      id: nextId,
      revisionNo: 2,
      parentRevisionId: revisionId,
      name: '후속 업무',
    })
    expect(
      await write((repo) =>
        repo.saveRevision(scope, {
          serviceId: id,
          revision: next,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    expect(
      (await database.client.query('select id from business_service_revisions')).rows,
    ).toHaveLength(1)
    expect(
      await write((repo) =>
        repo.saveRevision(scope, {
          serviceId: id,
          revision: next,
          expectedRevisionId: revisionId,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    expect(
      (await new DrizzleBusinessServiceRepository(database.db).getById(scope, id))
        ?.currentRevisionId,
    ).toBe(nextId)
  })
  it('읽기 저장소는 identity·개정 쓰기를 실행하지 않는다', async () => {
    const repo = new DrizzleBusinessServiceRepository(database.db)
    await expect(repo.insert(service)).rejects.toThrow('쓰기 트랜잭션')
    await expect(
      repo.saveRevision(scope, {
        serviceId: id,
        revision: revision(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toThrow('쓰기 트랜잭션')
  })
  it('유효하지 않은 hash와 아직 검증 저장소가 없는 요구·결과·운영 참조를 저장하지 않는다', async () => {
    await write((repo) => repo.insert(service))
    await expect(
      write((repo) =>
        repo.saveRevision(scope, {
          serviceId: id,
          revision: { ...revision(), payloadHash: 'a'.repeat(64) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      write((repo) =>
        repo.saveRevision(scope, {
          serviceId: id,
          revision: revision({ requirementRevisionId: nextId }),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect((await database.client.query('select id from business_service_revisions')).rows).toEqual(
      [],
    )
  })
  it('등록한 UUID 업무 mapping을 덮어쓰지 않고 원본 scenario JSON을 유지한다', async () => {
    await seed()
    await map()
    const before = (await database.client.query('select input,input_hash from scenario_revisions'))
      .rows
    expect(
      await new DrizzleBusinessServiceRepository(database.db).getProjectWorkload(
        scope,
        workloadId,
        REVISION_ID,
      ),
    ).toEqual(source)
    await expect(
      write((repo) =>
        repo.registerProjectWorkload({ ...source, quantity: { ...source.quantity, value: '200' } }),
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      write((repo) => repo.registerProjectWorkload({ ...source, templateWorkloadId: 'missing' })),
    ).rejects.toThrow()
    expect(
      (await database.client.query('select input,input_hash from scenario_revisions')).rows,
    ).toEqual(before)
  })
  it('배부 개정과 typed FK행을 저장하고 현재 head만 반환하여 과거 원량을 누적하지 않는다', async () => {
    await seed()
    await map()
    expect(
      await write((repo) =>
        repo.saveWorkloadBinding(scope, {
          revision: binding(),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(true)
    const next = binding({
      id: nextId,
      revisionNo: 2,
      parentRevisionId: bindingRevisionId,
      allocations: [
        { ...scope, serviceId: id, serviceRevisionId: revisionId, quantity: '50', share: '0.5' },
      ],
      unallocatedQuantity: '50',
      unallocatedShare: '0.5',
    })
    expect(
      await write((repo) =>
        repo.saveWorkloadBinding(scope, {
          revision: next,
          expectedRevisionId: bindingRevisionId,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    const repo = new DrizzleBusinessServiceRepository(database.db)
    expect(await repo.getWorkloadBindings(scope, workloadId, REVISION_ID)).toEqual([next])
    expect(await repo.getWorkloadBindingRevision(scope, bindingRevisionId)).toEqual(binding())
    expect(await repo.listWorkloadBindingRevisions(scope, bindingId, 10)).toHaveLength(2)
    expect(
      (await database.client.query('select service_revision_id from service_workload_allocations'))
        .rows,
    ).toHaveLength(2)
  })
  it('mapping당 다른 binding head와 잘못된 원량·서비스 개정 참조를 거부한다', async () => {
    await seed()
    await map()
    await expect(
      write((repo) =>
        repo.insertWorkloadBinding({
          ...service,
          id: nextId,
          projectId: PROJECT_ID,
          projectWorkloadId: workloadId,
          scenarioRevisionId: REVISION_ID,
        }),
      ),
    ).rejects.toThrow()
    await expect(
      write((repo) =>
        repo.saveWorkloadBinding(scope, {
          revision: binding({ unallocatedQuantity: '50' }),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toThrow()
    await expect(
      write((repo) =>
        repo.saveWorkloadBinding(scope, {
          revision: binding({
            allocations: [
              { ...scope, serviceId: id, serviceRevisionId: nextId, quantity: '100', share: '1' },
            ],
          }),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('binding의 stale CAS는 새 배분 행과 개정을 저장하지 않는다', async () => {
    await seed()
    await map()
    await write((repo) =>
      repo.saveWorkloadBinding(scope, {
        revision: binding(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    )
    const next = binding({ id: nextId, revisionNo: 2, parentRevisionId: bindingRevisionId })
    expect(
      await write((repo) =>
        repo.saveWorkloadBinding(scope, {
          revision: next,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    expect(
      (await database.client.query('select id from service_workload_binding_revisions')).rows,
    ).toHaveLength(1)
    expect(
      (await database.client.query('select binding_revision_id from service_workload_allocations'))
        .rows,
    ).toHaveLength(1)
  })

  it('직접 SQL도 배부 보존을 어기면 commit을 거부하고 개정을 남기지 않는다', async () => {
    await seed()
    await map()
    await expect(
      database.client.transaction(async (tx) => {
        await tx.query(
          `insert into service_workload_binding_revisions (id,organization_id,data_mode,binding_id,revision_no,parent_revision_id,schema_version,payload_hash,source_quantity,unallocated_quantity,unallocated_share,split_policy_revision_id,payload,created_by,created_at)
        values ($1,$2,'customer',$3,1,null,1,repeat('a',64),'100','50','0.5',null,'{}'::jsonb,$4,$5)`,
          [bindingRevisionId, ORG_ID, bindingId, USER_ID, time],
        )
      }),
    ).rejects.toThrow('workload quantity and share must be conserved')
    expect(
      (await database.client.query('select id from service_workload_binding_revisions')).rows,
    ).toEqual([])
  })

  it('직접 SQL도 원천 mapping·배부·확정 개정과 모드를 수정할 수 없다', async () => {
    await seed()
    await map()
    await write((repo) =>
      repo.saveWorkloadBinding(scope, {
        revision: binding(),
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    )
    await expect(
      database.client.query(
        "update project_workload_mappings set quantity='200' where project_workload_id=$1",
        [workloadId],
      ),
    ).rejects.toThrow()
    await expect(
      database.client.query(
        "update service_workload_allocations set quantity='200' where binding_revision_id=$1",
        [bindingRevisionId],
      ),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from service_workload_binding_revisions where id=$1', [
        bindingRevisionId,
      ]),
    ).rejects.toThrow()
    await expect(
      database.client.query("update service_workload_bindings set data_mode='demo' where id=$1", [
        bindingId,
      ]),
    ).rejects.toThrow()
    await expect(database.client.query('truncate service_workload_allocations')).rejects.toThrow()
  })

  it('SQL 반올림도 Decimal과 같은 소수 12자리 half-even을 사용한다', async () => {
    const result = await database.client.query<{ even: string; odd: string }>(
      `select enterprise_half_even_12(1.0000000000005)::text as even,enterprise_half_even_12(1.0000000000015)::text as odd`,
    )
    expect(Number(result.rows[0]?.even)).toBe(1)
    expect(result.rows[0]?.odd.startsWith('1.000000000002')).toBe(true)
  })
})
