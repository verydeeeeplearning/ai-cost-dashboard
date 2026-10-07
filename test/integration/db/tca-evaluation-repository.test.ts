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
      record: {
        ...scope,
        id: randomUUID(),
        createdBy: USER_ID,
        createdAt: '2026-10-07T00:00:00Z',
        document,
      },
    }
  }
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
