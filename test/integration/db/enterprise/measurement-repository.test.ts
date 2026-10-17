import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { DrizzleEnterpriseMeasurementRepository } from '@/infrastructure/db/repositories/enterprise-measurement-repository'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import {
  enterpriseMeasurementRevisionHash,
  measurementValidationHash,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import type { MeasurementImport } from '@/domain/enterprise/measurement-dataset'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'
import {
  MEASUREMENT_SERVICE_ID,
  MEASUREMENT_TIME,
  measurementDefinition,
  measurementRequirement,
  measurementDataset,
  outcomeRow,
} from '../../../support/enterprise-measurements'
const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const raw = (rows = [outcomeRow()]) => Buffer.from(JSON.stringify(rows))
const id = '00000000-0000-4000-8000-000000001008'
const secondImportId = '00000000-0000-4000-8000-000000001011'
function sourceImport(change: Partial<MeasurementImport> = {}): MeasurementImport {
  const dataset = measurementDataset([outcomeRow()])
  const sourceHash = createHash('sha256').update(raw()).digest('hex')
  const rights: EnterpriseSourceRightsRevision = {
    id: '00000000-0000-4000-8000-000000001021',
    entityId: '00000000-0000-4000-8000-000000001022',
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: MEASUREMENT_TIME,
    createdBy: USER_ID,
    sourceKind: 'telemetry',
    sourceRevisionId: 'telemetry-v1',
    checkedAt: MEASUREMENT_TIME,
    evidenceLocation: 'organization-import-policy-v1',
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: ['고객 내부 수입만 허용'],
  }
  const result: MeasurementImport = {
    ...scope,
    id,
    serviceId: MEASUREMENT_SERVICE_ID,
    definitionRevisionId: measurementDefinition.id,
    measurementKind: 'outcome',
    sourceHash,
    sourceRevisionId: 'telemetry-v1',
    mappingRevisionId: dataset.mappingRevisionId,
    parserVersion: 'enterprise-measurement-json/1',
    capture: {
      mode: 'stored',
      sourceLocation: 'uploaded/quality.json',
      storageLocation: `measurement-import:${id}`,
      bodyStored: true,
      rawBytesHash: sourceHash,
      capturedAt: MEASUREMENT_TIME,
      mimeType: 'application/json',
      encoding: 'utf-8',
      byteLength: raw().byteLength,
    },
    rights: { ...rights, payloadHash: enterpriseMeasurementRevisionHash(rights) },
    state: 'preview',
    generation: 0,
    validationHash: null,
    createdAt: MEASUREMENT_TIME,
    createdBy: USER_ID,
    records: dataset.records,
    errors: [],
    period: dataset.period,
    populationId: dataset.populationId,
    unit: dataset.unit,
    cohort: dataset.cohort,
    datumBasis: dataset.datumBasis,
    provenance: dataset.provenance,
    completeness: dataset.completeness,
    ...change,
  }
  return result
}
const withHash = <T extends { payloadHash: string }>(value: T): T => ({
  ...value,
  payloadHash: enterpriseMeasurementRevisionHash(value as never),
})
describe('측정·결과 정의의 typed 저장', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    await database.db.transaction(async (tx) => {
      await new DrizzleBusinessServiceRepository(tx as unknown as PlatformDatabase, true).insert({
        ...scope,
        id: MEASUREMENT_SERVICE_ID,
        currentRevisionId: null,
        generation: 0,
        createdAt: MEASUREMENT_TIME,
        updatedAt: MEASUREMENT_TIME,
        createdBy: USER_ID,
        archivedAt: null,
      })
    })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await database?.close()
  })
  const readSnapshot = <T>(work: (repo: DrizzleEnterpriseMeasurementRepository) => Promise<T>) =>
    database.db.transaction(async (tx) => {
      await tx.execute(sql`set transaction isolation level repeatable read read only`)
      const snapshot = createReadonlyQuerySnapshot(tx as unknown as PlatformDatabase)
      try {
        return await work(new DrizzleEnterpriseMeasurementRepository(snapshot.database))
      } finally {
        snapshot.close()
      }
    })
  const write = <T>(work: (repo: DrizzleEnterpriseMeasurementRepository) => Promise<T>) =>
    database.db.transaction((tx) =>
      work(new DrizzleEnterpriseMeasurementRepository(tx as unknown as PlatformDatabase, true)),
    )
  const seedDefinition = () =>
    write(async (repo) => {
      await repo.insertOutcomeDefinition(withHash(measurementDefinition))
      await repo.insertRequirement(withHash(measurementRequirement))
    })
  const validate = async (record = sourceImport()) =>
    write(async (repo) => {
      await repo.previewImport(record, raw(record.records as ReturnType<typeof outcomeRow>[]))
      return repo.validateImport(scope, {
        importId: record.id,
        expectedGeneration: 0,
        mappingRevisionId: record.mappingRevisionId,
        validationHash: measurementValidationHash(record),
      })
    })
  const confirmation = (
    record = sourceImport(),
    change: Partial<ReturnType<typeof measurementDataset>> = {},
  ) => ({
    revision: withHash({
      ...measurementDataset(record.records as ReturnType<typeof outcomeRow>[]),
      sourceImportId: record.id,
      sourceHash: record.sourceHash,
      ...change,
    }),
    expectedImportGeneration: 1,
    validationHash: measurementValidationHash(record),
    expectedRevisionId: null,
    expectedGeneration: 0,
    currentRights: record.rights,
  })
  it('고정 결과 정의와 요구 조건을 왕복하고 타 조직·모드 조회는 반환하지 않는다', async () => {
    await seedDefinition()
    const repo = new DrizzleEnterpriseMeasurementRepository(database.db)
    expect(await repo.getOutcomeDefinition(scope, measurementDefinition.id)).toEqual(
      withHash(measurementDefinition),
    )
    expect(await repo.getRequirement(scope, measurementRequirement.id)).toEqual(
      withHash(measurementRequirement),
    )
    expect(
      await repo.getRequirement(
        { ...scope, organizationId: SECOND_ORG_ID },
        measurementRequirement.id,
      ),
    ).toBeNull()
    expect(
      await repo.getOutcomeDefinition({ ...scope, dataMode: 'demo' }, measurementDefinition.id),
    ).toBeNull()
  })
  it('active 업무는 실제 같은 조직·모드·서비스의 완성된 결과와 요구 조건만 참조한다', async () => {
    await seedDefinition()
    const revision: BusinessServiceRevision = {
      ...scope,
      id: '00000000-0000-4000-8000-000000001030',
      entityId: MEASUREMENT_SERVICE_ID,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: MEASUREMENT_TIME,
      createdBy: USER_ID,
      name: '문의 응대',
      purpose: '최종 완료 지원',
      ownerRole: '상담 운영',
      organizationalUnitId: null,
      consumerScope: '상담원',
      lifecycleState: 'active',
      effectivePeriod: measurementDefinition.period,
      outcomeDefinitionRevisionIds: [measurementDefinition.id],
      operatingModelRevisionId: null,
      requirementRevisionId: measurementRequirement.id,
    }
    const hashed = { ...revision, payloadHash: computeBusinessServiceRevisionHash(revision) }
    expect(
      await database.db.transaction((tx) =>
        new DrizzleBusinessServiceRepository(tx as unknown as PlatformDatabase, true).saveRevision(
          scope,
          {
            serviceId: MEASUREMENT_SERVICE_ID,
            revision: hashed,
            expectedRevisionId: null,
            expectedGeneration: 0,
          },
        ),
      ),
    ).toBe(true)
    expect(
      await new DrizzleBusinessServiceRepository(database.db).getRevision(scope, hashed.id),
    ).toEqual(hashed)
    expect(
      (
        await database.client.query(
          'select definition_revision_id from business_service_outcome_definitions',
        )
      ).rows,
    ).toHaveLength(1)
    expect(
      (
        await database.client.query(
          'select requirement_revision_id from business_service_requirements',
        )
      ).rows,
    ).toHaveLength(1)
  })
  it('실제 raw bytes hash와 권리를 확인하며 같은 원문·매핑 미리보기는 ID를 재사용한다', async () => {
    await seedDefinition()
    const record = sourceImport()
    expect(await write((repo) => repo.previewImport(record, raw()))).toEqual({
      importId: record.id,
      created: true,
    })
    const duplicated = await write((repo) =>
      repo.previewImport(
        {
          ...record,
          id: secondImportId,
          capture: { ...record.capture, storageLocation: `measurement-import:${secondImportId}` },
        },
        raw(),
      ),
    )
    expect(duplicated).toEqual({ importId: record.id, created: false })
    expect(
      (await new DrizzleEnterpriseMeasurementRepository(database.db).getImport(scope, record.id))
        ?.state,
    ).toBe('preview')
    expect(
      (await database.client.query('select id from measurement_dataset_revisions')).rows,
    ).toEqual([])
    await expect(
      write((repo) => repo.previewImport(record, Buffer.from('different'))),
    ).rejects.toThrow()
  })
  it('확정은 preview를 우회하지 않고 검증 hash·매핑·generation을 재검사한다', async () => {
    await seedDefinition()
    const record = sourceImport()
    await write((repo) => repo.previewImport(record, raw()))
    await expect(
      write((repo) =>
        repo.confirmImport(scope, { ...confirmation(), expectedImportGeneration: 0 }),
      ),
    ).rejects.toThrow()
    expect(
      await write((repo) =>
        repo.validateImport(scope, {
          importId: record.id,
          expectedGeneration: 0,
          mappingRevisionId: measurementRequirement.id,
          validationHash: measurementValidationHash(record),
        }),
      ),
    ).toBe(false)
    await expect(
      write((repo) =>
        repo.validateImport(scope, {
          importId: record.id,
          expectedGeneration: 0,
          mappingRevisionId: record.mappingRevisionId,
          validationHash: 'b'.repeat(64),
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await validate()).toBe(true)
    expect(await write((repo) => repo.confirmImport(scope, confirmation()))).toBe(true)
    expect(
      await new DrizzleEnterpriseMeasurementRepository(database.db).currentDataset(
        scope,
        measurementDataset([]).entityId,
      ),
    ).toEqual(confirmation().revision)
    expect(await write((repo) => repo.confirmImport(scope, confirmation()))).toBe(false)
  })
  it('허용한 과거 저장 조건도 현재 이용권에서 회수되면 확정을 거부한다', async () => {
    await seedDefinition()
    await validate()
    await readSnapshot(async (repo) => {
      expect(await repo.getImport(scope, id)).not.toBeNull()
      expect(await repo.getImport(scope, id)).not.toBeNull()
    })
    const input = confirmation()
    const current = {
      ...input.currentRights,
      permissions: { ...input.currentRights.permissions, process: 'denied' as const },
    }
    await expect(
      write((repo) => repo.confirmImport(scope, { ...input, currentRights: withHash(current) })),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(
      (await database.client.query('select id from measurement_dataset_revisions')).rows,
    ).toEqual([])
  })
  it('명시적 대체는 새 head만 변경하고 과거 개정·원문을 보존한다', async () => {
    await seedDefinition()
    await validate()
    const initial = confirmation()
    await write((repo) => repo.confirmImport(scope, initial))
    const rows = [outcomeRow({ qualityPassed: false })],
      body = raw(rows),
      hash = createHash('sha256').update(body).digest('hex')
    const record = sourceImport({
      id: secondImportId,
      records: rows,
      sourceHash: hash,
      capture: {
        ...sourceImport().capture,
        storageLocation: `measurement-import:${secondImportId}`,
        rawBytesHash: hash,
        byteLength: body.byteLength,
      },
    })
    await validate(record)
    const next = confirmation(record, {
      id: '00000000-0000-4000-8000-000000001012',
      revisionNo: 2,
      parentRevisionId: initial.revision.id,
      supersedesRevisionId: initial.revision.id,
    })
    expect(
      await write((repo) =>
        repo.replaceDataset(scope, {
          ...next,
          expectedRevisionId: initial.revision.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    const repo = new DrizzleEnterpriseMeasurementRepository(database.db)
    expect(await repo.getDatasetRevision(scope, initial.revision.id)).toEqual(initial.revision)
    expect((await repo.currentDataset(scope, initial.revision.entityId))?.id).toBe(next.revision.id)
    await expect(
      database.client.query('delete from measurement_dataset_revisions where id=$1', [
        initial.revision.id,
      ]),
    ).rejects.toThrow()
  })
  it('읽기 저장소는 원문·정의·확정 쓰기를 실행하지 않는다', async () => {
    const repo = new DrizzleEnterpriseMeasurementRepository(database.db)
    await expect(repo.insertOutcomeDefinition(withHash(measurementDefinition))).rejects.toThrow(
      '쓰기 트랜잭션',
    )
    await expect(repo.previewImport(sourceImport(), raw())).rejects.toThrow('쓰기 트랜잭션')
  })
  it('같은 읽기 snapshot에서 측정 원문 SELECT를 한 번만 실행합니다', async () => {
    await seedDefinition()
    await write((repo) => repo.previewImport(sourceImport(), raw()))
    await database.db.transaction(async (tx) => {
      await tx.execute(sql`set transaction isolation level repeatable read read only`)
      const execute = vi.spyOn(tx, 'execute')
      const snapshot = createReadonlyQuerySnapshot(tx as unknown as PlatformDatabase)
      try {
        const repo = new DrizzleEnterpriseMeasurementRepository(snapshot.database)
        await Promise.all([
          repo.getImport(scope, id),
          repo.getImport(scope, id),
          repo.getImport(scope, id),
        ])
        const dialect = new PgDialect()
        expect(
          execute.mock.calls.filter(([statement]) =>
            dialect
              .sqlToQuery(statement as import('drizzle-orm').SQL)
              .sql.includes('from measurement_imports'),
          ),
        ).toHaveLength(1)
      } finally {
        snapshot.close()
      }
    })
  })
  it('같은 원문의 파싱·검증은 snapshot 안에서 공유하고 상태 변경 뒤 다시 검사합니다', async () => {
    await seedDefinition()
    await write((repo) => repo.previewImport(sourceImport(), raw()))
    const parse = vi.spyOn(EnterpriseMeasurementParser.prototype, 'parse')
    await readSnapshot(async (repo) => {
      const [first, second] = await Promise.all([
        repo.getImport(scope, id),
        repo.getImport(sourceImport(), id),
      ])
      ;(first!.records as unknown[]).length = 0
      expect(second!.records).toHaveLength(1)
      expect((await repo.getImport(scope, id))!.records).toHaveLength(1)
      expect(parse).toHaveBeenCalledTimes(1)
    })
    await validate()
    parse.mockClear()
    await readSnapshot(async (repo) => {
      const first = await repo.getImport(scope, id)
      expect(first).toMatchObject({ state: 'validated', generation: 1 })
      expect(await repo.getImport(scope, id)).toEqual(first)
      expect(parse).toHaveBeenCalledTimes(1)
    })
    parse.mockClear()
    await write(async (repo) => {
      await repo.getImport(scope, id)
      await repo.getImport(scope, id)
    })
    expect(parse).toHaveBeenCalledTimes(2)
  })
  it.each(['bytes', 'records', 'rights', 'parser', 'state'] as const)(
    '검증을 재사용한 뒤에도 새 snapshot의 %s 저장 응답 변조를 거부하고 복원 뒤 다시 읽습니다',
    async (kind) => {
      await seedDefinition()
      const record = sourceImport()
      await write((repo) => repo.previewImport(record, raw()))
      await readSnapshot(async (repo) => {
        await repo.getImport(scope, id)
        await repo.getImport(scope, id)
      })
      const stored = (
        await database.client.query('select * from measurement_imports where id=$1', [id])
      ).rows[0]!
      const payload =
        kind === 'records'
          ? { ...record, records: [] }
          : kind === 'rights'
            ? { ...record, rights: { ...record.rights, payloadHash: 'f'.repeat(64) } }
            : kind === 'parser'
              ? { ...record, parserVersion: 'unsupported/1' }
              : record
      // 실제 DB의 불변·전이 보호는 유지하고, 손상된 저장 응답 경계만 대역으로 재현합니다.
      const corrupted = {
        ...stored,
        payload,
        raw_bytes: kind === 'bytes' ? Buffer.from('tampered') : raw(),
        state: kind === 'state' ? 'validated' : 'preview',
      }
      const adapter = {
        execute: async (statement: import('drizzle-orm').SQL) =>
          new PgDialect().sqlToQuery(statement).sql.includes('from measurement_imports')
            ? { rows: [corrupted] }
            : database.db.execute(statement),
      } as unknown as PlatformDatabase
      const snapshot = createReadonlyQuerySnapshot(adapter)
      try {
        const repo = new DrizzleEnterpriseMeasurementRepository(snapshot.database)
        await expect(repo.getImport(scope, id)).rejects.toMatchObject({
          code: 'INTEGRITY_VIOLATION',
        })
        await expect(repo.getImport(scope, id)).rejects.toMatchObject({
          code: 'INTEGRITY_VIOLATION',
        })
      } finally {
        snapshot.close()
      }
      await readSnapshot(async (repo) => {
        expect(await repo.getImport(scope, id)).toEqual(record)
      })
    },
  )
})
