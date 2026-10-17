import { afterEach, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleEnterpriseObservationRepository } from '@/infrastructure/db/repositories/enterprise-observation-repository'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { ObservationRevision } from '@/domain/enterprise/observation-record'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import * as caseSchema from '@/infrastructure/persistence/decision-case-schema'
import * as measurementSchema from '@/infrastructure/persistence/enterprise-measurement-schema'
import {
  caseRevision,
  makeAlternative,
  metadata,
  serviceRevision,
  uid,
} from '../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())
const dialect = new PgDialect()

function fixture(kind: 'case' | 'alternative' | 'observation') {
  const decision: DecisionCaseRevision = {
    ...caseRevision,
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
  }
  const fixedCase = {
    ...decision,
    payloadHash: caseSchema.computeDecisionCaseRevisionHash(decision),
  }
  const alternative: AlternativeRevision = {
    ...makeAlternative(6),
    components: [],
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    qualityRatio: null,
    outcome: { status: 'unknown', reasonCode: 'RESULT_NOT_REGISTERED' },
  }
  const fixedAlternative = {
    ...alternative,
    payloadHash: caseSchema.computeAlternativeRevisionHash(alternative),
  }
  // 본문은 관측 계약의 필드만 사용합니다. 안건 본문을 관측 원문으로 가장하지 않습니다.
  const fixedObservation: ObservationRevision = {
    ...metadata(700, 701),
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    recordKind: 'review_condition',
    serviceId: uid(1),
    targetRevisionId: fixedCase.id,
    condition: { kind: 'manual' },
  }
  const value = {
    ...fixedObservation,
    payloadHash: measurementSchema.enterpriseMeasurementRevisionHash(fixedObservation),
  }
  const metadataRow = (v: typeof fixedCase | typeof fixedAlternative | typeof value) => ({
    id: v.id,
    organization_id: v.organizationId,
    data_mode: v.dataMode,
    entity_id: v.entityId,
    revision_no: v.revisionNo,
    parent_revision_id: v.parentRevisionId,
    schema_version: v.schemaVersion,
    payload_hash: v.payloadHash,
    created_by: v.createdBy,
    created_at: v.createdAt,
    payload: v,
  })
  const caseRow = {
    ...metadataRow(fixedCase),
    case_id: fixedCase.entityId,
    period_start: fixedCase.period.start,
    period_end: fixedCase.period.end,
    time_zone: fixedCase.period.timeZone,
    name: fixedCase.name,
    state: fixedCase.state,
    currency: fixedCase.currency,
    cost_basis: fixedCase.costBasis,
    baseline_alternative_revision_id: fixedCase.baselineAlternativeRevisionId,
    outcome_definition_revision_id: null,
    requirement_revision_id: null,
    cost_boundary_revision_id: null,
    review_policy_revision_id: null,
    deadline: null,
  }
  const alternativeRow = {
    ...metadataRow(fixedAlternative),
    payload: caseSchema.serializeAlternativeRevision(fixedAlternative),
    alternative_id: fixedAlternative.entityId,
    case_revision_id: fixedAlternative.caseRevisionId,
    period_start: fixedAlternative.period.start,
    period_end: fixedAlternative.period.end,
    time_zone: fixedAlternative.period.timeZone,
    name: fixedAlternative.name,
    change_type: fixedAlternative.changeType,
    currency: fixedAlternative.currency,
    outcome_definition_revision_id: null,
    requirement_revision_id: null,
    synthetic_dependency: true,
  }
  const observationRow = {
    ...metadataRow(value),
    service_id: value.serviceId,
    record_kind: value.recordKind,
    definition_revision_id: null,
    segment_revision_id: null,
    condition_revision_id: null,
    source_import_id: null,
    cost_ledger_revision_id: null,
    boundary_revision_id: null,
    outcome_dataset_revision_id: null,
  }
  const execute = vi.fn(async (query: SQL) => {
    const compiled = dialect.sqlToQuery(query)
    const text = compiled.sql
    if (
      /from (enterprise_decision_case_revisions|enterprise_decision_alternative_revisions|observation_revisions)\b/.test(
        text,
      ) &&
      (!compiled.params.includes(fixedCase.organizationId) ||
        !compiled.params.includes(fixedCase.dataMode))
    )
      return { rows: [] }
    if (text.includes('from enterprise_decision_case_revisions')) return { rows: [caseRow] }
    if (text.includes('from enterprise_decision_alternative_revisions'))
      return { rows: [alternativeRow] }
    if (text.includes('from observation_revisions')) return { rows: [observationRow] }
    if (text.includes('from enterprise_decision_case_alternatives'))
      return {
        rows: fixedCase.alternativeRevisionIds.map((id, display_order) => ({
          alternative_revision_id: id,
          display_order,
        })),
      }
    if (text.includes('from enterprise_decision_case_service_targets'))
      return { rows: [{ service_id: uid(1), service_revision_id: uid(2) }] }
    return { rows: [] }
  })
  const db = { execute } as unknown as PlatformDatabase
  vi.spyOn(DrizzleBusinessServiceRepository.prototype, 'getRevision').mockResolvedValue(
    serviceRevision,
  )
  const proof =
    kind === 'case'
      ? vi.spyOn(caseSchema, 'computeDecisionCaseRevisionHash')
      : kind === 'alternative'
        ? vi.spyOn(caseSchema, 'computeAlternativeRevisionHash')
        : vi.spyOn(measurementSchema, 'enterpriseMeasurementRevisionHash')
  const read = (database: PlatformDatabase, scope: EnterpriseScope = fixedCase) =>
    kind === 'case'
      ? new DrizzleDecisionCaseRepository(database).getRevision(scope, fixedCase.id)
      : kind === 'alternative'
        ? new DrizzleDecisionCaseRepository(database).getAlternativeRevision(
            scope,
            fixedAlternative.id,
          )
        : new DrizzleEnterpriseObservationRepository(database).getRevision(
            scope,
            'review_condition',
            value.id,
          )
  return { db, read, proof }
}

it.each(['case', 'alternative', 'observation'] as const)(
  '%s 원문·관계 검증은 같은 RO에서 한 번 수행하고 새 snapshot·쓰기에서는 다시 검증합니다',
  async (kind) => {
    const f = fixture(kind)
    const first = createReadonlyQuerySnapshot(f.db)
    const [a, b] = await Promise.all([f.read(first.database), f.read(first.database)])
    expect(a).toEqual(b)
    expect(f.proof).toHaveBeenCalledTimes(1)
    first.close()
    const next = createReadonlyQuerySnapshot(f.db)
    await f.read(next.database)
    expect(f.proof).toHaveBeenCalledTimes(2)
    next.close()
    await f.read(f.db)
    await f.read(f.db)
    expect(f.proof).toHaveBeenCalledTimes(4)
  },
)

it.each(['case', 'alternative', 'observation'] as const)(
  '%s 고정 검증은 같은 조직·mode의 호출자 부가 필드와 무관하게 재사용하고 다른 범위는 읽지 않습니다',
  async (kind) => {
    const f = fixture(kind)
    const snapshot = createReadonlyQuerySnapshot(f.db)
    const scope: EnterpriseScope = {
      organizationId: caseRevision.organizationId,
      dataMode: caseRevision.dataMode,
    }
    // 실제 작업·관측 호출자는 EnterpriseScope 자리에 전체 고정 개정을 전달합니다.
    const workItemScope = { ...scope, ...metadata(801, 802), organizationId: scope.organizationId }
    const otherWorkItemScope = {
      ...workItemScope,
      id: uid(803),
      entityId: uid(804),
      generation: 2,
      sources: [],
    }
    try {
      const first = await f.read(snapshot.database, scope)
      expect(first).not.toBeNull()
      expect(await f.read(snapshot.database, workItemScope)).toEqual(first)
      expect(await f.read(snapshot.database, otherWorkItemScope)).toEqual(first)
      expect(f.proof).toHaveBeenCalledTimes(1)

      expect(await f.read(snapshot.database, { ...scope, organizationId: uid(805) })).toBeNull()
      expect(await f.read(snapshot.database, { ...scope, dataMode: 'customer' })).toBeNull()
      expect(f.proof).toHaveBeenCalledTimes(1)
    } finally {
      snapshot.close()
    }
  },
)
