import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { createEnterpriseTestPglite } from '../../../support/enterprise-test-storage'
import { drizzle } from 'drizzle-orm/pglite'
import { sql } from 'drizzle-orm'
import { getTableConfig } from 'drizzle-orm/pg-core'
import {
  decisionCaseExternalTargets,
  decisionComponentExternalTargets,
} from '@/infrastructure/db/schema/enterprise-decision-targets'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleDecisionTargetReader } from '@/infrastructure/db/repositories/decision-target-reader'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { insertCaseExternalTarget } from '@/infrastructure/db/repositories/decision-target-storage'
import { computeDecisionCaseRevisionHash } from '@/infrastructure/persistence/decision-case-schema'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  externalDecisionTargetRow,
  parseExternalDecisionTargetRow,
} from '@/infrastructure/persistence/decision-target-schema'
import { createDecisionTargetsFixture } from '../../../support/enterprise-decision-targets'
import { SECOND_ORG_ID } from '../../../support/platform-db'

describe('service 외 고정 안건 대상의 실제 DB 저장', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionTargetsFixture>>
  beforeEach(async () => {
    fixture = await createDecisionTargetsFixture()
  })
  afterEach(async () => {
    await fixture?.database.close()
  })
  it.each(['resource', 'contract', 'portfolio'] as const)(
    '%s의 고정 개정을 안건과 대안 구성에 저장한다',
    async (kind) => {
      const target = fixture.targets.find((row) => row.type === kind)!
      const stored = await fixture.save(fixture.proposal([target]))
      const reader = new DrizzleDecisionCaseRepository(fixture.database.db)
      expect(await reader.getRevision(fixture.scope, stored.revision.id)).toEqual(stored.revision)
      expect(
        await reader.getAlternativeRevision(fixture.scope, stored.alternatives[0]!.id),
      ).toEqual(stored.alternatives[0])
    },
  )
  it('service와 세 외부 유형을 함께 저장하고 기존 service JSON을 보존한다', async () => {
    const stored = await fixture.save(
      fixture.proposal([...fixture.originalCase.targets, ...fixture.targets]),
    )
    const reader = new DrizzleDecisionCaseRepository(fixture.database.db)
    expect(await reader.getRevision(fixture.scope, stored.revision.id)).toEqual(stored.revision)
    expect(await reader.getAlternativeRevision(fixture.scope, stored.alternatives[1]!.id)).toEqual(
      stored.alternatives[1],
    )
    expect(await reader.getRevision(fixture.scope, fixture.originalCase.id)).toEqual(
      fixture.originalCase,
    )
    expect(stored.revision.schemaVersion).toBe(1)
    const count = await fixture.database.client.query<{ count: number }>(
      'select count(*)::integer as count from enterprise_decision_case_external_targets where case_revision_id=$1',
      [stored.revision.id],
    )
    expect(count.rows[0]!.count).toBe(3)
  })
  it.each(['resource', 'contract', 'portfolio'] as const)(
    '%s 고정 reader는 타 조직·다른 mode·다른 entity를 찾지 않는다',
    async (kind) => {
      const target = fixture.targets.find((row) => row.type === kind)!
      const reader = new DrizzleDecisionTargetReader(fixture.database.db)
      expect((await reader.readRevision(fixture.scope, target))?.type).toBe(kind)
      expect(
        await reader.readRevision({ ...fixture.scope, organizationId: SECOND_ORG_ID }, target),
      ).toBeNull()
      expect(
        await reader.readRevision({ ...fixture.scope, dataMode: 'customer' }, target),
      ).toBeNull()
      const wrong =
        target.type === 'resource'
          ? { ...target, resourceId: randomUUID() }
          : target.type === 'contract'
            ? { ...target, contractId: randomUUID() }
            : { ...target, portfolioId: randomUUID() }
      expect(await reader.readRevision(fixture.scope, wrong)).toBeNull()
      const proposal = fixture.proposal([wrong])
      await expect(fixture.save(proposal)).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(
        await new DrizzleDecisionCaseRepository(fixture.database.db).getById(
          fixture.scope,
          proposal.revision.entityId,
        ),
      ).toBeNull()
    },
  )
  it.each(
    (['resource', 'contract', 'portfolio'] as const).flatMap((type) =>
      (['currency', 'period', 'timezone'] as const).map((kind) => ({ type, kind })),
    ),
  )(
    '$type / $kind 외부 대상 조건이 다르면 안건·대안·head를 함께 되돌린다',
    async ({ type, kind }) => {
      const proposal = fixture.proposal([fixture.targets.find((target) => target.type === type)!])
      const input = {
        ...proposal.revision,
        ...(kind === 'currency'
          ? { currency: 'USD' }
          : {
              period: {
                ...proposal.revision.period,
                ...(kind === 'timezone'
                  ? { timeZone: 'Asia/Seoul' }
                  : { end: '2028-10-01T00:00:00Z' }),
              },
            }),
      }
      const revision = { ...input, payloadHash: computeDecisionCaseRevisionHash(input) }
      await expect(fixture.save({ ...proposal, revision })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
      const counts = await fixture.database.client.query<{ count: number }>(
        'select count(*)::integer as count from enterprise_decision_case_revisions where case_id=$1',
        [revision.entityId],
      )
      expect(counts.rows[0]!.count).toBe(0)
    },
  )
  it('대안 구성은 안건의 정확한 target entity와 고정 revision을 사용한다', async () => {
    const proposal = fixture.proposal([fixture.targets[0]!])
    const wrong = fixture.proposal([fixture.targets[1]!]).alternatives[0]!
    const source = {
      ...wrong,
      id: proposal.alternatives[0]!.id,
      entityId: proposal.alternatives[0]!.entityId,
      caseRevisionId: proposal.revision.id,
    }
    const { computeAlternativeRevisionHash } =
      await import('@/infrastructure/persistence/decision-case-schema')
    const alternative = { ...source, payloadHash: computeAlternativeRevisionHash(source) }
    await expect(
      fixture.save({ ...proposal, alternatives: [alternative, proposal.alternatives[1]!] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      await new DrizzleDecisionCaseRepository(fixture.database.db).getById(
        fixture.scope,
        proposal.revision.entityId,
      ),
    ).toBeNull()
  })
  it('대상 head가 새 통화 개정으로 이동해도 과거 안건은 고정 개정을 읽는다', async () => {
    const stored = await fixture.save(fixture.proposal([fixture.targets[0]!]))
    const input = {
      ...fixture.pool,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: fixture.pool.id,
      currency: 'USD',
    }
    const revision = { ...input, payloadHash: computeInvestmentRevisionHash(input) }
    await fixture.database.db.transaction(async (raw) => {
      await new DrizzleEnterpriseResourceRepository(
        raw as unknown as PlatformDatabase,
        true,
      ).saveRevision(fixture.scope, {
        revision,
        expectedRevisionId: fixture.pool.id,
        expectedGeneration: 1,
      })
    })
    const reader = new DrizzleDecisionCaseRepository(fixture.database.db)
    expect(await reader.getRevision(fixture.scope, stored.revision.id)).toEqual(stored.revision)
    const fixed = await new DrizzleDecisionTargetReader(fixture.database.db).readRevision(
      fixture.scope,
      fixture.targets[0]!,
    )
    expect(fixed?.revision.id).toBe(fixture.pool.id)
    expect(fixed?.type === 'resource' ? fixed.revision.currency : null).toBe('KRW')
  })
  it('strict typed 링크 parser는 유형 중복·미지원 필드·빠진 개정을 거부한다', () => {
    const row = externalDecisionTargetRow(fixture.targets[0]!)
    expect(parseExternalDecisionTargetRow(fixture.originalCase, row)).toEqual(fixture.targets[0])
    expect(() =>
      parseExternalDecisionTargetRow(fixture.scope, {
        ...row,
        contract_revision_id: fixture.contract.id,
      }),
    ).toThrow()
    expect(() =>
      parseExternalDecisionTargetRow(fixture.scope, { ...row, resource_revision_id: null }),
    ).toThrow()
    expect(() => parseExternalDecisionTargetRow(fixture.scope, { ...row, latest: true })).toThrow()
  })
  it('raw SQL이 외부 대상 타입·entity/FK·JSON·중복 유형을 위조하지 못한다', async () => {
    const target = fixture.targets[0]!,
      row = externalDecisionTargetRow(target)
    const insert =
      'insert into enterprise_decision_case_external_targets (organization_id,data_mode,case_revision_id,target_type,target_id,resource_revision_id,contract_revision_id,portfolio_revision_id) values ($1,$2,$3,$4,$5,$6,$7,$8)'
    const parameters = [
      fixture.scope.organizationId,
      fixture.scope.dataMode,
      fixture.originalCase.id,
      row.target_type,
      row.target_id,
      row.resource_revision_id,
      null,
      null,
    ]
    await expect(fixture.database.client.query(insert, parameters)).rejects.toMatchObject({
      code: '23514',
    })
    await expect(
      fixture.database.client.query(insert, [
        ...parameters.slice(0, 4),
        randomUUID(),
        row.resource_revision_id,
        null,
        null,
      ]),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      fixture.database.client.query(insert, [...parameters.slice(0, 7), fixture.portfolio.id]),
    ).rejects.toMatchObject({ code: '23514' })
    const stored = await fixture.save(fixture.proposal([target]))
    await expect(
      fixture.database.client.query(insert, [
        fixture.scope.organizationId,
        fixture.scope.dataMode,
        stored.revision.id,
        'resource',
        fixture.contract.entityId,
        fixture.pool.id,
        null,
        null,
      ]),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      fixture.database.client.query(insert, [
        SECOND_ORG_ID,
        fixture.scope.dataMode,
        stored.revision.id,
        'resource',
        fixture.pool.entityId,
        fixture.pool.id,
        null,
        null,
      ]),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      fixture.database.client.query(insert, [
        fixture.scope.organizationId,
        'customer',
        stored.revision.id,
        'resource',
        fixture.pool.entityId,
        fixture.pool.id,
        null,
        null,
      ]),
    ).rejects.toMatchObject({ code: '23503' })
    const component = fixture.originalAlternatives[0]!.components[0]!
    await expect(
      fixture.database.client.query(
        'insert into enterprise_decision_component_external_targets (organization_id,data_mode,alternative_revision_id,component_id,target_type,target_id,resource_revision_id) values ($1,$2,$3,$4,$5,$6,$7)',
        [
          fixture.scope.organizationId,
          fixture.scope.dataMode,
          fixture.originalAlternatives[0]!.id,
          component.id,
          'resource',
          fixture.pool.entityId,
          fixture.pool.id,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })
  it.each([
    'enterprise_decision_case_external_targets',
    'enterprise_decision_component_external_targets',
  ])('%s의 update·delete·truncate를 SQL에서 거부한다', async (table) => {
    await fixture.save()
    await expect(
      fixture.database.client.exec('update ' + table + " set target_type='contract'"),
    ).rejects.toThrow()
    await expect(fixture.database.client.exec('delete from ' + table)).rejects.toThrow()
    await expect(fixture.database.client.exec('truncate ' + table)).rejects.toThrow()
  })
  it('사용자 trigger를 우회해도 실제 유형별 복합 FK가 다른 entity·조직·mode를 차단한다', async () => {
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_external_targets disable trigger user',
    )
    const query =
      'insert into enterprise_decision_case_external_targets (organization_id,data_mode,case_revision_id,target_type,target_id,resource_revision_id,contract_revision_id,portfolio_revision_id) values ($1,$2,$3,$4,$5,$6,$7,$8)'
    try {
      for (const target of fixture.targets) {
        const row = externalDecisionTargetRow(target)
        const valid = [
          fixture.scope.organizationId,
          fixture.scope.dataMode,
          fixture.originalCase.id,
          row.target_type,
          row.target_id,
          row.resource_revision_id,
          row.contract_revision_id,
          row.portfolio_revision_id,
        ]
        await expect(
          fixture.database.client.query(query, [
            ...valid.slice(0, 4),
            randomUUID(),
            ...valid.slice(5),
          ]),
        ).rejects.toMatchObject({ code: '23503' })
        await expect(
          fixture.database.client.query(query, [SECOND_ORG_ID, ...valid.slice(1)]),
        ).rejects.toMatchObject({ code: '23503' })
        await expect(
          fixture.database.client.query(query, [valid[0], 'customer', ...valid.slice(2)]),
        ).rejects.toMatchObject({ code: '23503' })
      }
    } finally {
      await fixture.database.client.exec(
        'alter table enterprise_decision_case_external_targets enable trigger user',
      )
    }
  })
  it('leaf schema의 column·PK·FK·CHECK·index 이름을 실제 SQL 저장 제안과 대사한다', async () => {
    for (const table of [decisionCaseExternalTargets, decisionComponentExternalTargets]) {
      const config = getTableConfig(table)
      const columns = await fixture.database.client.query<{ column_name: string }>(
        'select column_name from information_schema.columns where table_name=$1 order by ordinal_position',
        [config.name],
      )
      expect(columns.rows.map((row) => row.column_name).toSorted()).toEqual(
        config.columns.map((column) => column.name).toSorted(),
      )
      const constraints = await fixture.database.client.query<{ conname: string }>(
        'select conname from pg_constraint where conrelid=$1::regclass',
        [config.name],
      )
      const names = constraints.rows.map((row) => row.conname)
      for (const key of config.primaryKeys) expect(names).toContain(key.getName())
      for (const key of config.foreignKeys) expect(names).toContain(key.getName())
      for (const check of config.checks) expect(names).toContain(check.name)
      const indexes = await fixture.database.client.query<{ indexname: string }>(
        'select indexname from pg_indexes where tablename=$1',
        [config.name],
      )
      for (const index of config.indexes)
        expect(indexes.rows.map((row) => row.indexname)).toContain(index.config.name)
    }
  })
  it('raw SQL 대안 JSON의 외부 구성은 typed component 행과 링크를 생략할 수 없다', async () => {
    const source = fixture.originalAlternatives[0]!
    const input = {
      ...source,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: source.id,
      components: source.components.map((c) => ({ ...c, target: fixture.targets[0]! })),
    }
    const { computeAlternativeRevisionHash, serializeAlternativeRevision } =
      await import('@/infrastructure/persistence/decision-case-schema')
    const value = { ...input, payloadHash: computeAlternativeRevisionHash(input) }
    await expect(
      fixture.database.db.transaction(async (raw) => {
        await (raw as unknown as PlatformDatabase).execute(
          sql`insert into enterprise_decision_alternative_revisions (id,organization_id,alternative_id,case_revision_id,data_mode,revision_no,parent_revision_id,schema_version,payload_hash,name,change_type,currency,period_start,period_end,time_zone,outcome_definition_revision_id,requirement_revision_id,synthetic_dependency,payload,created_at,created_by) values (${value.id},${value.organizationId},${value.entityId},${value.caseRevisionId},${value.dataMode},2,${source.id},1,${value.payloadHash},${value.name},${value.changeType},${value.currency},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},null,null,${value.syntheticDependency},${JSON.stringify(serializeAlternativeRevision(value))}::jsonb,${new Date(value.createdAt)},${value.createdBy})`,
        )
      }),
    ).rejects.toMatchObject({ code: '23514' })
    expect(
      (
        await fixture.database.client.query(
          'select id from enterprise_decision_alternative_revisions where id=$1',
          [value.id],
        )
      ).rows,
    ).toHaveLength(0)
  })
  async function rawCase(currency = 'KRW', omitLink = false) {
    const input = {
      ...fixture.originalCase,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: fixture.originalCase.id,
      state: 'draft' as const,
      targets: [fixture.targets[0]!],
      baselineAlternativeRevisionId: null,
      alternativeRevisionIds: [],
      currency,
    }
    const value = { ...input, payloadHash: computeDecisionCaseRevisionHash(input) }
    await fixture.database.db.transaction(async (raw) => {
      const db = raw as unknown as PlatformDatabase
      await db.execute(
        sql`insert into enterprise_decision_case_revisions (id,organization_id,case_id,data_mode,revision_no,parent_revision_id,schema_version,payload_hash,name,state,baseline_alternative_revision_id,outcome_definition_revision_id,requirement_revision_id,cost_boundary_revision_id,review_policy_revision_id,period_start,period_end,time_zone,currency,cost_basis,deadline,payload,created_at,created_by) values (${value.id},${value.organizationId},${value.entityId},${value.dataMode},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${value.name},${value.state},null,null,null,null,null,${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.currency},${value.costBasis},null,${JSON.stringify(value)}::jsonb,${new Date(value.createdAt)},${value.createdBy})`,
      )
      if (!omitLink)
        await insertCaseExternalTarget(db, fixture.scope, value.id, fixture.targets[0]!)
    })
  }
  it('SQL insert도 다른 통화의 외부 대상과 빠진 typed 링크를 commit할 수 없다', async () => {
    await expect(rawCase('USD')).rejects.toMatchObject({ cause: { code: '23514' } })
    await expect(rawCase('KRW', true)).rejects.toMatchObject({ code: '23514' })
    const revisions = await fixture.database.client.query<{ count: number }>(
      'select count(*)::integer as count from enterprise_decision_case_revisions where case_id=$1',
      [fixture.originalCase.entityId],
    )
    expect(revisions.rows[0]!.count).toBe(1)
  })
  it('payload와 hash를 함께 위조해도 typed 고정 링크가 다르면 read를 거부한다', async () => {
    const stored = await fixture.save(fixture.proposal([fixture.targets[0]!]))
    const input = { ...stored.revision, targets: [fixture.targets[1]!] }
    const forged = { ...input, payloadHash: computeDecisionCaseRevisionHash(input) }
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_revisions disable trigger user',
    )
    await fixture.database.client.query(
      'update enterprise_decision_case_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
      [JSON.stringify(forged), forged.payloadHash, forged.id],
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_revisions enable trigger user',
    )
    await expect(
      new DrizzleDecisionCaseRepository(fixture.database.db).getRevision(fixture.scope, forged.id),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('portfolio choice→고정 안건→같은 portfolio 대상의 재귀 순환을 제한한다', async () => {
    const target = fixture.targets[2]!
    const input = { ...fixture.originalCase, targets: [target] }
    const forged = { ...input, payloadHash: computeDecisionCaseRevisionHash(input) }
    // 오직 이 합성 DB에서 악의적 손상을 구성합니다. FK는 활성 상태를 유지합니다.
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_revisions disable trigger user',
    )
    await fixture.database.client.query(
      'update enterprise_decision_case_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
      [JSON.stringify(forged), forged.payloadHash, forged.id],
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_revisions enable trigger user',
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_service_targets disable trigger user',
    )
    await fixture.database.client.query(
      'delete from enterprise_decision_case_service_targets where case_revision_id=$1',
      [forged.id],
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_case_service_targets enable trigger user',
    )
    await insertCaseExternalTarget(fixture.database.db, fixture.scope, forged.id, target)
    // 선택된 대안의 service 구성은 순환 graph 검사 전에 안건 대응을 통과하도록 제거합니다.
    const source = fixture.originalAlternatives.find(
      (row) => row.id === fixture.choice.alternativeRevisionId,
    )!
    const { computeAlternativeRevisionHash, serializeAlternativeRevision } =
      await import('@/infrastructure/persistence/decision-case-schema')
    const alternativeInput = {
      ...source,
      components: source.components.map((c) => ({ ...c, target: null })),
    }
    const alternative = {
      ...alternativeInput,
      payloadHash: computeAlternativeRevisionHash(alternativeInput),
    }
    await fixture.database.client.exec(
      'alter table enterprise_decision_alternative_revisions disable trigger user',
    )
    await fixture.database.client.query(
      'update enterprise_decision_alternative_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
      [
        JSON.stringify(serializeAlternativeRevision(alternative)),
        alternative.payloadHash,
        alternative.id,
      ],
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_alternative_revisions enable trigger user',
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_alternative_components disable trigger user',
    )
    await fixture.database.client.query(
      'update enterprise_decision_alternative_components set service_id=null,service_revision_id=null where alternative_revision_id=$1',
      [alternative.id],
    )
    await fixture.database.client.exec(
      'alter table enterprise_decision_alternative_components enable trigger user',
    )
    await expect(
      new DrizzleDecisionTargetReader(fixture.database.db).readRevision(fixture.scope, target),
    ).rejects.toThrow('재귀 순환')
  })
  it('전용 파일 DB를 닫고 다시 열어도 고정 안건·대안·외부 대상을 재현한다', async () => {
    const stored = await fixture.save()
    const dump = await fixture.database.client.dumpDataDir('none')
    const storage = await createEnterpriseTestPglite('decision-target-durable', {
      durable: true,
      loadDataDir: dump,
    })
    const directory = storage.directory,
      client = storage.client
    await client.waitReady
    await storage.close()
    const reopened = new PGlite(directory)
    await reopened.waitReady
    try {
      const reader = new DrizzleDecisionCaseRepository(
        drizzle({ client: reopened }) as unknown as PlatformDatabase,
      )
      expect(await reader.getRevision(fixture.scope, stored.revision.id)).toEqual(stored.revision)
      expect(
        await reader.getAlternativeRevision(fixture.scope, stored.alternatives[0]!.id),
      ).toEqual(stored.alternatives[0])
    } finally {
      await reopened.close()
    }
  }, 120_000)
})
