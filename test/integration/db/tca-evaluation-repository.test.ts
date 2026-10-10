import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DrizzleTcaEvaluationRepository } from '@/infrastructure/db/repositories/tca-evaluation-repository'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { fixture } from '../../unit/domain/tca/ledger-fixture'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { seedProjectFoundation, PROJECT_ID } from '../../support/platform-project-db'
import { syntheticScenario } from '../../support/application'
import {
  ARCHIVED_TCA_ARTIFACT_HASH,
  ARCHIVED_A906_TCA_ARTIFACT_HASH,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}

describe('TC 입력7·결과3의 고정 DB 실행', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => database.close())
  async function seed() {
    const data = fixture()
    const boundaryInput = {
      ...data.boundary,
      ...scope,
      createdBy: USER_ID,
      target: { type: 'project' as const, projectId: PROJECT_ID, workloadIds: [] },
    }
    const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    const lines = data.ledger.lines.map((source) => {
      const value = { ...source, ...scope, createdBy: USER_ID }
      return { ...value, payloadHash: computeTcaRevisionHash(value) }
    })
    const ledgerInput = { ...data.ledger, ...scope, createdBy: USER_ID, lines }
    const ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(database.db)
    await unitOfWork.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
      await tx.costLedgers.saveLedgerRevision(scope, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const input = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...scope,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    })
    const document = await evaluateTca({ input, boundary, ledger }, hasher)
    return {
      unitOfWork,
      fixed: { input, boundary, ledger },
      record: {
        ...scope,
        id: randomUUID(),
        createdBy: USER_ID,
        createdAt: '2026-10-07T00:00:00Z',
        document,
      },
    }
  }
  it.each([ARCHIVED_TCA_ARTIFACT_HASH, ARCHIVED_A906_TCA_ARTIFACT_HASH])(
    '보관 아티팩트 %s의 기존 SQL 문서·해시·지문은 복원하고 신규 저장은 거부한다',
    async (artifactHash) => {
      const { unitOfWork, record, fixed } = await seed()
      const document = await reproduceTcaForArtifact(
        { ...record.document, engineArtifactHash: artifactHash },
        fixed,
        hasher,
      )
      // 최적화 전 이미 저장된 행을 나타내는 격리 fixture다. 현행 writer로 과거 행을 만들지 않는다.
      await database.client.query(
        `insert into tca_evaluations(id,organization_id,data_mode,boundary_revision_id,ledger_revision_id,definition_revision_id,definition_service_id,engine_version,policy_version,input_hash,result_hash,fingerprint,document,created_by,created_at)
       values($1,$2,$3,$4,$5,null,null,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          record.id,
          record.organizationId,
          record.dataMode,
          document.inputManifest.boundaryRevisionId,
          document.inputManifest.ledgerRevisionId,
          document.engineVersion,
          document.policyVersion,
          document.inputHash,
          document.resultHash,
          document.fingerprint,
          JSON.stringify(document),
          record.createdBy,
          record.createdAt,
        ],
      )
      const readBytes = () =>
        database.client.query<{
          document: string
          input_hash: string
          result_hash: string
          fingerprint: string
        }>(
          'select document::text,input_hash,result_hash,fingerprint from tca_evaluations where id=$1',
          [record.id],
        )
      const before = await readBytes()
      expect(
        (
          await unitOfWork.readSnapshot(({ tcaEvaluations }) =>
            tcaEvaluations.getById(scope, record.id),
          )
        )?.document,
      ).toEqual(document)
      await expect(
        unitOfWork.writeSnapshot(({ tcaEvaluations }) =>
          tcaEvaluations.insert({ ...record, id: randomUUID(), document }),
        ),
      ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
      expect((await readBytes()).rows).toEqual(before.rows)
      expect(
        (await database.client.query('select count(*)::int as count from tca_evaluations')).rows,
      ).toEqual([{ count: 1 }])
    },
  )
  it('기존 artifact 미기록 결과의 원래 입력해시·지문을 복원하고 새 저장에는 요구한다', async () => {
    const { unitOfWork, record } = await seed()
    const { engineArtifactHash: _artifact, ...old } = record.document
    const { engineArtifactHash: _manifestArtifact, ...inputManifest } = old.inputManifest
    void _artifact
    void _manifestArtifact
    const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: old.engineVersion,
        policyVersion: old.policyVersion,
        inputHash,
        resultHash: old.resultHash,
      }),
    )
    const document = { ...old, inputManifest, inputHash, fingerprint }
    // Represents an already saved pre-artifact row; current writers never create it.
    await database.client.query(
      `insert into tca_evaluations(id,organization_id,data_mode,boundary_revision_id,ledger_revision_id,definition_revision_id,definition_service_id,engine_version,policy_version,input_hash,result_hash,fingerprint,document,created_by,created_at)
      values($1,$2,$3,$4,$5,null,null,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        record.id,
        record.organizationId,
        record.dataMode,
        inputManifest.boundaryRevisionId,
        inputManifest.ledgerRevisionId,
        document.engineVersion,
        document.policyVersion,
        document.inputHash,
        document.resultHash,
        document.fingerprint,
        JSON.stringify(document),
        record.createdBy,
        record.createdAt,
      ],
    )
    expect(
      (
        await unitOfWork.readSnapshot(({ tcaEvaluations }) =>
          tcaEvaluations.getById(scope, record.id),
        )
      )?.document,
    ).toEqual(document)
    await expect(
      unitOfWork.writeSnapshot(({ tcaEvaluations }) =>
        tcaEvaluations.insert({ ...record, id: randomUUID(), document }),
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    const unchanged = await database.client.query<{
      document: unknown
      input_hash: string
      fingerprint: string
    }>('select document,input_hash,fingerprint from tca_evaluations where id=$1', [record.id])
    expect(unchanged.rows[0]).toEqual({ document, input_hash: inputHash, fingerprint })
  })
  it('고정 run을 저장하고 readonly 메서드만 제공하며 조직·모드로 격리한다', async () => {
    const { unitOfWork, record } = await seed()
    await unitOfWork.run(({ tcaEvaluations }) => tcaEvaluations.insert(record))
    await unitOfWork.readSnapshot(async ({ tcaEvaluations }) => {
      expect('insert' in tcaEvaluations).toBe(false)
      expect(await tcaEvaluations.getById(scope, record.id)).toMatchObject({
        id: record.id,
        document: record.document,
      })
      expect(await tcaEvaluations.findByInputHash(scope, record.document.inputHash)).toMatchObject({
        id: record.id,
      })
      expect(
        await tcaEvaluations.getById({ ...scope, organizationId: SECOND_ORG_ID }, record.id),
      ).toBeNull()
      expect(await tcaEvaluations.getById({ ...scope, dataMode: 'customer' }, record.id)).toBeNull()
    })
    expect(
      (await database.client.query('select count(*)::int as count from calculation_runs')).rows,
    ).toEqual([{ count: 0 }])
  })
  it('결과를 자체 일관된 해시로 위조해도 고정 원장 재현 대사에서 거부한다', async () => {
    const { unitOfWork, record } = await seed()
    const result = {
      ...record.document.result,
      total: { status: 'calculated' as const, value: { amount: '1', currency: 'KRW' } },
    }
    const resultHash = await hasher.sha256Hex(canonicalJson(result))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: record.document.engineVersion,
        engineArtifactHash: record.document.engineArtifactHash,
        policyVersion: record.document.policyVersion,
        inputHash: record.document.inputHash,
        resultHash,
      }),
    )
    await expect(
      unitOfWork.run(({ tcaEvaluations }) =>
        tcaEvaluations.insert({
          ...record,
          document: { ...record.document, result, resultHash, fingerprint },
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect((await database.client.query('select id from tca_evaluations')).rows).toHaveLength(0)
  })
  it('오류는 실행과 업무를 함께 되돌리고 저장 후 UPDATE·DELETE·TRUNCATE를 거부한다', async () => {
    const { unitOfWork, record } = await seed()
    await expect(
      unitOfWork.run(async ({ tcaEvaluations }) => {
        await tcaEvaluations.insert(record)
        throw new Error('합성 실패')
      }),
    ).rejects.toThrow('합성 실패')
    expect((await database.client.query('select id from tca_evaluations')).rows).toHaveLength(0)
    await unitOfWork.run(({ tcaEvaluations }) => tcaEvaluations.insert(record))
    for (const statement of [
      'update tca_evaluations set created_at=now()',
      'delete from tca_evaluations',
      'truncate tca_evaluations',
    ])
      await expect(database.client.query(statement)).rejects.toThrow()
    await expect(new DrizzleTcaEvaluationRepository(database.db).insert(record)).rejects.toThrow(
      '쓰기 transaction',
    )
  })
})
