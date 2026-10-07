import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import {
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { createHash } from 'node:crypto'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'
import {
  caseRevision,
  makeAlternative,
  serviceRevision,
  uid,
} from '../../../unit/domain/enterprise/decision-fixtures'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { DrizzleEnterpriseMeasurementRepository } from '@/infrastructure/db/repositories/enterprise-measurement-repository'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { fixture as ledgerFixture } from '../../../unit/domain/tca/ledger-fixture'

const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}

function fixture() {
  const target = {
    ...scope,
    type: 'service' as const,
    serviceId: uid(1),
    serviceRevisionId: uid(2),
  }
  const caseValue = {
    ...caseRevision,
    ...scope,
    createdBy: USER_ID,
    targets: [target],
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
  }
  const fixedCase = { ...caseValue, payloadHash: computeDecisionCaseRevisionHash(caseValue) }
  const alternatives = [6, 8].map((id) => {
    const source = makeAlternative(id)
    const value = {
      ...source,
      ...scope,
      createdBy: USER_ID,
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
      components: source.components.map((component) => ({ ...component, target })),
    }
    return { ...value, payloadHash: computeAlternativeRevisionHash(value) }
  })
  return { fixedCase, alternatives }
}

describe('안건·대안·고정 평가 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    await database.db.transaction(async (tx) => {
      const services = new DrizzleBusinessServiceRepository(tx as unknown as PlatformDatabase, true)
      await services.insert({
        ...scope,
        id: uid(1),
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: serviceRevision.createdAt,
        updatedAt: serviceRevision.createdAt,
        archivedAt: null,
      })
      const value = {
        ...serviceRevision,
        ...scope,
        createdBy: USER_ID,
        lifecycleState: 'proposed' as const,
        outcomeDefinitionRevisionIds: [],
        requirementRevisionId: null,
      }
      await services.saveRevision(scope, {
        serviceId: uid(1),
        revision: { ...value, payloadHash: computeBusinessServiceRevisionHash(value) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
  })
  afterEach(async () => database.close())

  async function save(
    data: {
      fixedCase: DecisionCaseRevision
      alternatives: readonly AlternativeRevision[]
    } = fixture(),
  ) {
    await database.db.transaction(async (tx) => {
      const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
      await cases.insert({
        ...scope,
        id: uid(3),
        currentRevisionId: null,
        generation: 0,
        createdBy: USER_ID,
        createdAt: data.fixedCase.createdAt,
        updatedAt: data.fixedCase.createdAt,
        archivedAt: null,
      })
      expect(
        await cases.saveRevision(scope, {
          caseId: uid(3),
          revision: data.fixedCase,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      for (const alternative of data.alternatives) await cases.saveAlternative(scope, alternative)
    })
    return data
  }

  async function policies(status: 'draft' | 'complete' = 'complete') {
    const source = fixture().fixedCase
    const definitionInput = {
      ...measurementDefinition,
      ...scope,
      id: uid(20),
      entityId: uid(120),
      serviceId: uid(1),
      period: source.period,
      populationId: 'completed-inquiries',
    }
    const definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    const requirementInput = {
      ...measurementRequirement,
      status,
      ...scope,
      id: uid(21),
      entityId: uid(121),
      serviceId: uid(1),
      definitionRevisionId: definition.id,
      period: source.period,
      populationId: definition.populationId,
    }
    const requirement = {
      ...requirementInput,
      payloadHash: enterpriseMeasurementRevisionHash(requirementInput),
    }
    const boundaryInput = {
      ...ledgerFixture().boundary,
      ...scope,
      id: uid(22),
      entityId: uid(122),
      createdBy: USER_ID,
      target: { type: 'service' as const, serviceId: uid(1), serviceRevisionId: uid(2) },
      period: source.period,
    }
    const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    await database.db.transaction(async (raw) => {
      const db = raw as unknown as PlatformDatabase
      const measurements = new DrizzleEnterpriseMeasurementRepository(db, true)
      await measurements.insertOutcomeDefinition(definition)
      await measurements.insertRequirement(requirement)
      await new DrizzleCostLedgerRepository(db, true).insertBoundaryRevision(boundary)
    })
    const refs = {
      outcomeDefinitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
      costBoundaryRevisionId: boundary.id,
    }
    return { refs, definition, requirement, boundary }
  }

  it('미완성 품질 요구를 확정된 평가 조건으로 선택하지 않는다', async () => {
    const { refs } = await policies('draft')
    const source = fixture()
    const value = { ...source.fixedCase, ...refs }
    await expect(
      save({
        fixedCase: { ...value, payloadHash: computeDecisionCaseRevisionHash(value) },
        alternatives: source.alternatives,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (await database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(0)
  })

  it('같은 업무·조직·모드·기간의 고정 정의·요구·비용 경계를 안건과 대안에 저장한다', async () => {
    const { refs } = await policies()
    const source = fixture()
    const caseInput = { ...source.fixedCase, ...refs }
    const fixedCase = { ...caseInput, payloadHash: computeDecisionCaseRevisionHash(caseInput) }
    const alternatives = source.alternatives.map((source) => {
      const value = {
        ...source,
        outcomeDefinitionRevisionId: refs.outcomeDefinitionRevisionId,
        requirementRevisionId: refs.requirementRevisionId,
      }
      return { ...value, payloadHash: computeAlternativeRevisionHash(value) }
    })
    await save({ fixedCase, alternatives })
    const reader = new DrizzleDecisionCaseRepository(database.db)
    expect(await reader.getRevision(scope, fixedCase.id)).toEqual(fixedCase)
    expect(await reader.getAlternativeRevision(scope, alternatives[0]!.id)).toEqual(alternatives[0])
  })

  it('없는 고정 요구 참조는 identity와 개정을 함께 되돌린다', async () => {
    const { refs } = await policies()
    const source = fixture()
    const value = { ...source.fixedCase, ...refs, requirementRevisionId: uid(999) }
    await expect(
      save({
        fixedCase: { ...value, payloadHash: computeDecisionCaseRevisionHash(value) },
        alternatives: source.alternatives,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      (await database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(0)
  })

  it('정의·요구 참조가 안건의 기간과 다르면 고정 저장을 거부한다', async () => {
    const { refs } = await policies()
    const source = fixture()
    const value = {
      ...source.fixedCase,
      ...refs,
      period: { ...source.fixedCase.period, end: '2026-11-01T00:00:00Z' },
    }
    await expect(
      save({
        fixedCase: { ...value, payloadHash: computeDecisionCaseRevisionHash(value) },
        alternatives: source.alternatives,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (await database.client.query('select id from enterprise_decision_cases')).rows,
    ).toHaveLength(0)
  })

  it('순환된 안건·기준안·대안을 같은 transaction에 저장하고 scope별로 읽는다', async () => {
    const data = await save()
    const cases = new DrizzleDecisionCaseRepository(database.db)
    expect(await cases.getRevision(scope, uid(4))).toEqual(data.fixedCase)
    expect(await cases.getAlternativeRevision(scope, uid(6))).toEqual(data.alternatives[0])
    expect(await cases.getRevision({ ...scope, organizationId: SECOND_ORG_ID }, uid(4))).toBeNull()
    expect(await cases.getRevision({ ...scope, dataMode: 'demo' }, uid(4))).toBeNull()
    expect(await cases.listAlternativeRevisions(scope, uid(4))).toHaveLength(2)
    expect(await cases.list(scope, { limit: 10 })).toHaveLength(1)
  })

  it('기준안 개정이 없는 transaction은 commit 때 실패하고 안건·head·후보를 모두 되돌린다', async () => {
    const data = fixture()
    await expect(
      database.db.transaction(async (tx) => {
        const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
        await cases.insert({
          ...scope,
          id: uid(3),
          currentRevisionId: null,
          generation: 0,
          createdBy: USER_ID,
          createdAt: data.fixedCase.createdAt,
          updatedAt: data.fixedCase.createdAt,
          archivedAt: null,
        })
        await cases.saveRevision(scope, {
          caseId: uid(3),
          revision: data.fixedCase,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
      }),
    ).rejects.toThrow()
    expect(await new DrizzleDecisionCaseRepository(database.db).getById(scope, uid(3))).toBeNull()
    expect(
      (
        await database.client.query(
          'select count(*)::int as count from enterprise_decision_case_alternatives',
        )
      ).rows,
    ).toEqual([{ count: 0 }])
  })

  it('기대 head 충돌에서 개정을 만들지 않으며 고정 개정의 UPDATE·DELETE를 거부한다', async () => {
    const data = await save()
    await database.db.transaction(async (tx) => {
      const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
      expect(
        await cases.saveRevision(scope, {
          caseId: uid(3),
          revision: data.fixedCase,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(false)
    })
    await expect(
      database.client.query('update enterprise_decision_case_revisions set name=$1 where id=$2', [
        '변경',
        uid(4),
      ]),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from enterprise_decision_alternative_revisions where id=$1', [
        uid(6),
      ]),
    ).rejects.toThrow()
    expect(
      (
        await database.client.query(
          'select count(*)::int as count from enterprise_decision_case_revisions',
        )
      ).rows,
    ).toEqual([{ count: 1 }])
  })

  it('현재 typed저장소가 없는 자원 대상과 잘못된 payload hash를 거부한다', async () => {
    const data = await save()
    await expect(
      database.db.transaction(async (tx) => {
        const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
        await cases.saveAlternative(scope, {
          ...data.alternatives[0]!,
          payloadHash: 'f'.repeat(64),
        })
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      database.db.transaction(async (tx) => {
        const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
        const value = {
          ...data.fixedCase,
          id: uid(250),
          revisionNo: 2,
          parentRevisionId: uid(4),
          targets: [
            {
              ...scope,
              type: 'resource' as const,
              resourceId: uid(251),
              resourceRevisionId: uid(252),
            },
          ],
        }
        await cases.saveRevision(scope, {
          caseId: uid(3),
          revision: { ...value, payloadHash: computeDecisionCaseRevisionHash(value) },
          expectedRevisionId: uid(4),
          expectedGeneration: 1,
        })
      }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
  })

  it('보호 trigger를 우회한 시험 변조도 저장 원문·typed관계 대사에서 거부한다', async () => {
    await save()
    await database.client.query(
      'alter table enterprise_decision_alternative_revisions disable trigger user',
    )
    await database.client.query(
      "update enterprise_decision_alternative_revisions set payload=jsonb_set(payload,'{name}',to_jsonb('변조된 대안'::text)) where id=$1",
      [uid(6)],
    )
    await database.client.query(
      'alter table enterprise_decision_alternative_revisions enable trigger user',
    )
    await expect(
      new DrizzleDecisionCaseRepository(database.db).getAlternativeRevision(scope, uid(6)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('고정 문서·입력 참조·선택 사건을 저장하며 평가를 선택으로 자동 승격하지 않는다', async () => {
    const data = await save()
    const document = await evaluateDecision(
      { caseRevision: data.fixedCase, alternatives: data.alternatives },
      hasher,
    )
    const value = {
      ...scope,
      id: uid(200),
      caseRevisionId: uid(4),
      document,
      createdAt: data.fixedCase.createdAt,
      createdBy: USER_ID,
    }
    await database.db.transaction(async (tx) =>
      new DrizzleEnterpriseEvaluationRepository(tx as unknown as PlatformDatabase, true).insert(
        value,
      ),
    )
    const evaluations = new DrizzleEnterpriseEvaluationRepository(database.db)
    expect(await evaluations.getById(scope, uid(200))).toEqual({
      ...value,
      createdAt: new Date(value.createdAt).toISOString(),
    })
    expect(await evaluations.getDecisionRecord(scope, uid(201))).toBeNull()
    await database.db.transaction(async (tx) =>
      new DrizzleEnterpriseEvaluationRepository(
        tx as unknown as PlatformDatabase,
        true,
      ).appendDecisionRecord(
        {
          ...scope,
          id: uid(201),
          caseRevisionId: uid(4),
          evaluationRunId: uid(200),
          selectionType: 'defer',
          selectedAlternativeRevisionId: null,
          reason: '필수 자료 확인 뒤 재검토',
          conditions: [],
          recordedAt: value.createdAt,
          recordedBy: USER_ID,
          supersedesRecordId: null,
        },
        null,
      ),
    )
    expect((await evaluations.getDecisionRecord(scope, uid(201)))?.selectionType).toBe('defer')
    const cloneRecord = (id: string, supersedes: string | null) =>
      database.client.query(
        `insert into enterprise_decision_records (id,organization_id,data_mode,case_revision_id,evaluation_run_id,selection_type,selected_alternative_revision_id,supersedes_record_id,payload,recorded_at,recorded_by)
       select $1::uuid,organization_id,data_mode,case_revision_id,evaluation_run_id,selection_type,selected_alternative_revision_id,$2::uuid,payload||jsonb_build_object('id',($1::uuid)::text,'supersedesRecordId',($2::uuid)::text),recorded_at,recorded_by from enterprise_decision_records where id=$3`,
        [id, supersedes, uid(201)],
      )
    await expect(cloneRecord(uid(202), null)).rejects.toThrow(
      'initial decision record already exists',
    )
    await cloneRecord(uid(203), uid(201))
    await expect(cloneRecord(uid(204), uid(201))).rejects.toThrow('cannot branch')
    expect((await evaluations.getCurrentDecisionRecord(scope, uid(3)))?.id).toBe(uid(203))
    expect(
      await evaluations.getById({ ...scope, organizationId: SECOND_ORG_ID }, uid(200)),
    ).toBeNull()
    await expect(
      database.client.query(
        'update enterprise_decision_evaluations set result_hash=$1 where id=$2',
        ['f'.repeat(64), uid(200)],
      ),
    ).rejects.toThrow()
  })

  it('새 head 이후에도 이전 평가의 고정 개정과 fingerprint를 유지한다', async () => {
    const data = await save()
    const document = await evaluateDecision(
      { caseRevision: data.fixedCase, alternatives: data.alternatives },
      hasher,
    )
    await database.db.transaction(async (tx) =>
      new DrizzleEnterpriseEvaluationRepository(tx as unknown as PlatformDatabase, true).insert({
        ...scope,
        id: uid(200),
        caseRevisionId: uid(4),
        document,
        createdAt: data.fixedCase.createdAt,
        createdBy: USER_ID,
      }),
    )
    await database.db.transaction(async (tx) => {
      const cases = new DrizzleDecisionCaseRepository(tx as unknown as PlatformDatabase, true)
      const draft = {
        ...data.fixedCase,
        id: uid(304),
        revisionNo: 2,
        parentRevisionId: uid(4),
        createdAt: '2026-10-08T00:00:00Z',
        baselineAlternativeRevisionId: uid(306),
        alternativeRevisionIds: [uid(306), uid(308)],
      }
      const next = { ...draft, payloadHash: computeDecisionCaseRevisionHash(draft) }
      expect(
        await cases.saveRevision(scope, {
          caseId: uid(3),
          revision: next,
          expectedRevisionId: uid(4),
          expectedGeneration: 1,
        }),
      ).toBe(true)
      for (const [index, original] of data.alternatives.entries()) {
        const revision = {
          ...original,
          id: uid(index === 0 ? 306 : 308),
          caseRevisionId: uid(304),
          revisionNo: 2,
          parentRevisionId: original.id,
          createdAt: next.createdAt,
        }
        await cases.saveAlternative(scope, {
          ...revision,
          payloadHash: computeAlternativeRevisionHash(revision),
        })
      }
    })
    expect(
      (await new DrizzleDecisionCaseRepository(database.db).getById(scope, uid(3)))
        ?.currentRevisionId,
    ).toBe(uid(304))
    expect(
      (await new DrizzleEnterpriseEvaluationRepository(database.db).getById(scope, uid(200)))
        ?.document,
    ).toEqual(document)
  })

  it('고정 평가 문서의 내용 변조는 hash·행 대사에서 거부한다', async () => {
    const data = await save()
    const document = await evaluateDecision(
      { caseRevision: data.fixedCase, alternatives: data.alternatives },
      hasher,
    )
    await database.db.transaction(async (tx) =>
      new DrizzleEnterpriseEvaluationRepository(tx as unknown as PlatformDatabase, true).insert({
        ...scope,
        id: uid(200),
        caseRevisionId: uid(4),
        document,
        createdAt: data.fixedCase.createdAt,
        createdBy: USER_ID,
      }),
    )
    await database.client.query('alter table enterprise_decision_evaluations disable trigger user')
    await database.client.query(
      "update enterprise_decision_evaluations set payload=jsonb_set(payload,'{result,syntheticDependency}','false'::jsonb) where id=$1",
      [uid(200)],
    )
    await database.client.query('alter table enterprise_decision_evaluations enable trigger user')
    await expect(
      new DrizzleEnterpriseEvaluationRepository(database.db).getById(scope, uid(200)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
