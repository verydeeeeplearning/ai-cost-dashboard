import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { createPresentationReadUnitOfWork } from '../../support/presentation-read-unit-of-work'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { fixture, id, money } from '../../unit/domain/tca/ledger-fixture'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { seedProjectFoundation, PROJECT_ID } from '../../support/platform-project-db'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { CostLedgerIdentity } from '@/application/tca/ports/cost-ledger-repository'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { unknownCost, calculatedCost } from '@/domain/value-objects/cost-value'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { toTcaRevisionPayload } from '@/infrastructure/persistence/tca-ledger-schema'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'

const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
function input() {
  const sample = fixture()
  const boundary = {
    ...sample.boundary,
    ...scope,
    createdBy: USER_ID,
    target: { type: 'project' as const, projectId: PROJECT_ID, workloadIds: [] },
  }
  const fixedBoundary = { ...boundary, payloadHash: computeTcaRevisionHash(boundary) }
  const lines = sample.ledger.lines.map((line) => {
    const value = { ...line, ...scope, createdBy: USER_ID }
    return { ...value, payloadHash: computeTcaRevisionHash(value) }
  })
  const revision = { ...sample.ledger, ...scope, createdBy: USER_ID, lines }
  const fixedRevision = { ...revision, payloadHash: computeTcaRevisionHash(revision) }
  const identity: CostLedgerIdentity = {
    ...scope,
    id: revision.entityId,
    currentRevisionId: null,
    generation: 0,
    createdAt: revision.createdAt,
    updatedAt: revision.createdAt,
    createdBy: USER_ID,
  }
  return { boundary: fixedBoundary, revision: fixedRevision, identity }
}

describe('TCA 비용 원장의 고정 저장과 원자 head', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database?.close())
  const write = <T>(action: (repo: DrizzleCostLedgerRepository) => Promise<T>) =>
    database.db.transaction((tx) =>
      action(new DrizzleCostLedgerRepository(tx as unknown as PlatformDatabase, true)),
    )
  const seed = () =>
    write(async (repo) => {
      const value = input()
      await repo.insertLedger(value.identity)
      await repo.insertBoundaryRevision(value.boundary)
      for (const line of value.revision.lines) await repo.insertCostLineRevision(line)
      expect(
        await repo.saveLedgerRevision(scope, {
          revision: value.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      return value
    })
  it('RO 범위의 원장 복제는 분리하며 다음 범위에서는 같은 원장의 정규화 훼손을 다시 검사합니다', async () => {
    const value = await seed(),
      uow = createPresentationReadUnitOfWork(database.db)
    const options = { queryPlanKey: 'a'.repeat(64) }
    await uow.readGroup(
      (group) =>
        group.readSnapshot(async (tx) => {
          const first = await tx.costLedgers.getLedgerRevision(scope, value.revision.id)
          expect(first).not.toBeNull()
          ;(first!.lines as unknown[]).length = 0
          const second = await tx.costLedgers.getLedgerRevision(scope, value.revision.id)
          expect(second!.lines.length).toBe(value.revision.lines.length)
        }),
      options,
    )
    await uow.readGroup(
      (group) =>
        group.readSnapshot(async (tx) => {
          expect(
            (await tx.costLedgers.getLedgerRevision(scope, value.revision.id))!.lines.length,
          ).toBe(value.revision.lines.length)
        }),
      options,
    )
    await database.client.exec('ALTER TABLE tca_ledger_lines DISABLE TRIGGER USER')
    await database.client.query('DELETE FROM tca_ledger_lines WHERE ledger_revision_id=$1', [
      value.revision.id,
    ])
    await expect(
      uow.readGroup(
        (group) =>
          group.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(scope, value.revision.id)),
        options,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('실제 서비스의 exact 개정만 경계로 채택한다', async () => {
    const value = input(),
      serviceId = id(981),
      serviceRevisionId = id(982)
    const service = {
      ...scope,
      id: serviceId,
      currentRevisionId: null,
      generation: 0,
      createdAt: value.boundary.createdAt,
      updatedAt: value.boundary.createdAt,
      createdBy: USER_ID,
      archivedAt: null,
    }
    const source = {
      ...scope,
      id: serviceRevisionId,
      entityId: serviceId,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: service.createdAt,
      createdBy: USER_ID,
      name: '업무',
      purpose: '비용 범위 확인',
      ownerRole: '운영 담당',
      organizationalUnitId: null,
      consumerScope: '내부',
      lifecycleState: 'proposed' as const,
      effectivePeriod: value.boundary.period,
      outcomeDefinitionRevisionIds: [],
      operatingModelRevisionId: null,
      requirementRevisionId: null,
    }
    await database.db.transaction(async (tx) => {
      const repo = new DrizzleBusinessServiceRepository(tx as unknown as PlatformDatabase, true)
      await repo.insert(service)
      await repo.saveRevision(scope, {
        serviceId,
        revision: { ...source, payloadHash: computeBusinessServiceRevisionHash(source) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const boundary = {
      ...value.boundary,
      target: { type: 'service' as const, serviceId, serviceRevisionId },
    }
    const fixed = { ...boundary, payloadHash: computeTcaRevisionHash(boundary) }
    await write((repo) => repo.insertBoundaryRevision(fixed))
    expect(
      await new DrizzleCostLedgerRepository(
        database.db as unknown as PlatformDatabase,
      ).getBoundaryRevision(scope, fixed.id),
    ).toEqual(fixed)
    const wrong = {
      ...fixed,
      id: id(983),
      entityId: id(1983),
      target: { ...boundary.target, serviceId: id(984) },
    }
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision({ ...wrong, payloadHash: computeTcaRevisionHash(wrong) }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('프로젝트 업무 FK와 비용행 연결을 실제 typed 행으로 보존한다', async () => {
    const value = input(),
      workloadId = id(985)
    await database.client.query(
      'insert into project_workloads(id,organization_id,project_id,data_mode) values($1,$2,$3,$4)',
      [workloadId, ORG_ID, PROJECT_ID, scope.dataMode],
    )
    const boundary = {
      ...value.boundary,
      target: { type: 'project' as const, projectId: PROJECT_ID, workloadIds: [workloadId] },
    }
    const fixed = { ...boundary, payloadHash: computeTcaRevisionHash(boundary) }
    const line = {
      ...value.revision.lines[0]!,
      scope: { kind: 'direct_workload' as const, projectWorkloadId: workloadId },
    }
    const fixedLine = { ...line, payloadHash: computeTcaRevisionHash(line) }
    await write(async (repo) => {
      await repo.insertBoundaryRevision(fixed)
      await repo.insertCostLineRevision(fixedLine)
    })
    const repo = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    expect(await repo.getBoundaryRevision(scope, fixed.id)).toEqual(fixed)
    expect(await repo.getCostLineRevision(scope, fixedLine.id)).toEqual(fixedLine)
    expect(
      (await database.client.query('select * from tca_cost_line_workloads')).rows,
    ).toHaveLength(1)
    const wrong = {
      ...line,
      id: id(986),
      entityId: id(1986),
      scope: { ...line.scope, projectWorkloadId: id(987) },
    }
    await expect(
      write((repo) =>
        repo.insertCostLineRevision({ ...wrong, payloadHash: computeTcaRevisionHash(wrong) }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const crossMode = { ...boundary, id: id(988), entityId: id(1988), dataMode: 'demo' as const }
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision({
          ...crossMode,
          payloadHash: computeTcaRevisionHash(crossMode),
        }),
      ),
    ).rejects.toThrow()
  })
  it('저장소를 우회한 raw 분해도 원금 보존과 membership 누락을 검사한다', async () => {
    const value = input(),
      parent = value.revision.lines[0]!
    const source = {
      ...parent,
      id: id(970),
      entityId: id(1970),
      sourceLineKey: 'raw-decomposition',
      inclusion: 'allocation_decomposition' as const,
      includedInLineId: parent.entityId,
      originalAmount: calculatedCost(money('1')),
    }
    const child = { ...source, payloadHash: computeTcaRevisionHash(source) },
      candidate = { ...value.revision, lines: [...value.revision.lines, child] }
    const revision = { ...candidate, payloadHash: computeTcaRevisionHash(candidate) }
    for (const missing of [false, true])
      await expect(
        database.db.transaction(async (tx) => {
          const repo = new DrizzleCostLedgerRepository(tx as unknown as PlatformDatabase, true)
          await repo.insertLedger(value.identity)
          await repo.insertBoundaryRevision(value.boundary)
          for (const line of revision.lines) await repo.insertCostLineRevision(line)
          await tx.execute(
            sql`insert into tca_ledger_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id) values(${revision.id},${ORG_ID},${scope.dataMode},${revision.entityId},1,null,1,${revision.payloadHash},${JSON.stringify(toTcaRevisionPayload(revision))}::jsonb,${USER_ID},${new Date(revision.createdAt)},${revision.boundaryRevisionId})`,
          )
          if (!missing)
            for (const [position, line] of revision.lines.entries())
              await tx.execute(
                sql`insert into tca_ledger_lines(organization_id,data_mode,ledger_revision_id,boundary_revision_id,line_revision_id,line_entity_id,parent_line_entity_id,source_line_key,economic_event_id,inclusion,position) values(${ORG_ID},${scope.dataMode},${revision.id},${revision.boundaryRevisionId},${line.id},${line.entityId},${line.includedInLineId},${line.sourceLineKey},${line.economicEventId},${line.inclusion},${position})`,
              )
          await tx.execute(
            sql`update tca_ledgers set current_revision_id=${revision.id},generation=1,updated_at=${new Date(revision.createdAt)} where id=${revision.entityId}`,
          )
        }),
      ).rejects.toThrow(
        missing
          ? 'complete ordered fixed ledger lines required'
          : 'gross decomposition amounts must be conserved',
      )
    expect((await database.client.query('select * from tca_ledgers')).rows).toHaveLength(0)
  })
  it('미확인 분해는 저장 뒤에도 역산 없이 부분합·합성 의존을 보존한다', async () => {
    const value = input(),
      source = { ...value.revision.lines[0]!, originalAmount: calculatedCost(money('100')) }
    const parent = { ...source, payloadHash: computeTcaRevisionHash(source) }
    const children = [
      calculatedCost(money('60')),
      unknownCost('SOURCE_MISSING', ['split.amount']),
    ].map((amount, index) => {
      const line = {
        ...parent,
        id: id(975 + index),
        entityId: id(1975 + index),
        sourceLineKey: `partial-${index}`,
        inclusion: 'allocation_decomposition' as const,
        includedInLineId: parent.entityId,
        originalAmount: amount,
      }
      return { ...line, payloadHash: computeTcaRevisionHash(line) }
    })
    const candidate = {
      ...value.revision,
      lines: [parent, ...value.revision.lines.slice(1), ...children],
    }
    const revision = { ...candidate, payloadHash: computeTcaRevisionHash(candidate) }
    await write(async (repo) => {
      await repo.insertLedger(value.identity)
      await repo.insertBoundaryRevision(value.boundary)
      for (const line of revision.lines) await repo.insertCostLineRevision(line)
      expect(
        await repo.saveLedgerRevision(scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const persisted = await new DrizzleCostLedgerRepository(
      database.db as unknown as PlatformDatabase,
    ).getLedgerRevision(scope, revision.id)
    expect(persisted).toEqual(revision)
    const evaluated = evaluateCostLedger(value.boundary, persisted!)
    expect(evaluated.total).toMatchObject({ status: 'unknown', knownPartial: money('42500060') })
    expect(evaluated.syntheticDependency).toBe(true)
  })
  it('저장된 payload의 hash·엄격 형식 손상을 읽기에서 거부한다', async () => {
    const value = await seed(),
      repo = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    await database.client.query('alter table tca_cost_line_revisions disable trigger user')
    await database.client.query(
      'update tca_cost_line_revisions set payload=payload||\'{"secret":1}\'::jsonb where id=$1',
      [value.revision.lines[0]!.id],
    )
    await expect(
      repo.getCostLineRevision(scope, value.revision.lines[0]!.id),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(repo.getLedgerRevision(scope, value.revision.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('모든 TCA 고정 개정·연결·identity의 TRUNCATE를 차단한다', async () => {
    for (const table of [
      'tca_ledgers',
      'tca_boundary_revisions',
      'tca_boundary_workloads',
      'tca_cost_line_revisions',
      'tca_cost_line_workloads',
      'tca_ledger_revisions',
      'tca_ledger_lines',
    ])
      await expect(database.client.query(`truncate ${table} cascade`)).rejects.toThrow()
  })
  it('엄격한 Money·부분합·합성·행 순서를 보존하고 다른 조직·mode 읽기를 숨긴다', async () => {
    const value = await seed(),
      repo = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    expect(await repo.getLedgerRevision(scope, value.revision.id)).toEqual(value.revision)
    expect(await repo.getBoundaryRevision(scope, value.boundary.id)).toEqual(value.boundary)
    expect(await repo.getCostLineRevision(scope, value.revision.lines[0]!.id)).toEqual(
      value.revision.lines[0],
    )
    expect(await repo.getLedger(scope, value.identity.id)).toMatchObject({
      generation: 1,
      currentRevisionId: value.revision.id,
    })
    for (const other of [
      { ...scope, organizationId: SECOND_ORG_ID },
      { ...scope, dataMode: 'demo' as const },
    ])
      expect(await repo.getLedgerRevision(other, value.revision.id)).toBeNull()
    const next = {
      ...value.revision.lines[0]!,
      id: id(950),
      revisionNo: 2,
      parentRevisionId: value.revision.lines[0]!.id,
      originalAmount: unknownCost('SOURCE_MISSING', ['amount'], money('2')),
    }
    const fixed = { ...next, payloadHash: computeTcaRevisionHash(next) }
    await write((repo) => repo.insertCostLineRevision(fixed))
    expect(await repo.getCostLineRevision(scope, fixed.id)).toEqual(fixed)
  })
  it('head CAS 충돌은 새 개정과 membership을 하나도 저장하지 않는다', async () => {
    const value = await seed(),
      next = { ...value.revision, id: id(951), revisionNo: 2, parentRevisionId: value.revision.id }
    const revision = { ...next, payloadHash: computeTcaRevisionHash(next) }
    expect(
      await write((repo) =>
        repo.saveLedgerRevision(scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    expect((await database.client.query('select * from tca_ledger_revisions')).rows).toHaveLength(1)
    expect(
      (
        await database.client.query('select * from tca_ledger_lines where ledger_revision_id=$1', [
          revision.id,
        ])
      ).rows,
    ).toHaveLength(0)
    expect(
      await write((repo) =>
        repo.saveLedgerRevision(scope, {
          revision,
          expectedRevisionId: value.revision.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
  })
  it('원문·economicEvent 중복과 분해 보존 실패는 transaction 전체를 되돌린다', async () => {
    for (const kind of ['source', 'event', 'decomposition']) {
      const value = input(),
        source = value.revision.lines[0]!
      const bad: CostLineRevision = {
        ...source,
        id: id(960),
        entityId: id(1960),
        sourceLineKey: kind === 'source' ? source.sourceLineKey : 'extra',
        economicEventId: source.economicEventId,
        inclusion: kind === 'decomposition' ? 'allocation_decomposition' : 'separate',
        includedInLineId: kind === 'decomposition' ? source.entityId : null,
        originalAmount: calculatedCost(money('1')),
      }
      const line = { ...bad, payloadHash: computeTcaRevisionHash(bad) },
        candidate = { ...value.revision, lines: [...value.revision.lines, line] }
      const revision = { ...candidate, payloadHash: computeTcaRevisionHash(candidate) }
      await expect(
        write(async (repo) => {
          await repo.insertLedger(value.identity)
          await repo.insertBoundaryRevision(value.boundary)
          for (const item of revision.lines) await repo.insertCostLineRevision(item)
          await repo.saveLedgerRevision(scope, {
            revision,
            expectedRevisionId: null,
            expectedGeneration: 0,
          })
        }),
      ).rejects.toThrow()
      expect((await database.client.query('select * from tca_ledgers')).rows).toHaveLength(0)
    }
  })
  it('가짜 hash·존재하지 않는 exact 행·다른 조직 FK를 채택하지 않는다', async () => {
    const value = input()
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision({ ...value.boundary, payloadHash: 'f'.repeat(64) }),
      ),
    ).rejects.toThrow()
    const changed = {
      ...value.boundary,
      target: { type: 'service' as const, serviceId: id(990), serviceRevisionId: id(991) },
    }
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision({ ...changed, payloadHash: computeTcaRevisionHash(changed) }),
      ),
    ).rejects.toThrow()
    await expect(
      write(async (repo) => {
        await repo.insertLedger(value.identity)
        await repo.insertBoundaryRevision(value.boundary)
        await repo.saveLedgerRevision(scope, {
          revision: value.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
      }),
    ).rejects.toThrow()
  })
  it('과거 개정과 head generation을 SQL로 임의 수정하지 못한다', async () => {
    const value = await seed()
    await expect(
      database.client.query(
        'update tca_cost_line_revisions set payload=payload||\'{"secret":1}\'::jsonb where id=$1',
        [value.revision.lines[0]!.id],
      ),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from tca_boundary_revisions where id=$1', [value.boundary.id]),
    ).rejects.toThrow()
    await expect(
      database.client.query('update tca_ledgers set generation=20 where id=$1', [
        value.identity.id,
      ]),
    ).rejects.toThrow()
  })
  it('읽기 저장소는 쓰기를 거부하고 존재하지 않는 고정 환율 UUID를 확정하지 않는다', async () => {
    const value = input(),
      repo = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    await expect(repo.insertLedger(value.identity)).rejects.toThrow()
    const changed = { ...value.boundary, fxPolicyRevisionId: id(980) }
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision({ ...changed, payloadHash: computeTcaRevisionHash(changed) }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
