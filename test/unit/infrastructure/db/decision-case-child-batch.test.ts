import { afterEach, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleDecisionTargetReader } from '@/infrastructure/db/repositories/decision-target-reader'
import { DrizzleEnterpriseFixedReferenceReader } from '@/infrastructure/db/repositories/enterprise-fixed-reference-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
  serializeAlternativeRevision,
} from '@/infrastructure/persistence/decision-case-schema'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import {
  caseRevision,
  decisionScope,
  makeAlternative,
  serviceRevision,
  uid,
} from '../../domain/enterprise/decision-fixtures'
afterEach(() => vi.restoreAllMocks())
type Row = Record<string, unknown>
function setup() {
  const alternatives = [6, 8].map((n, i) => {
    const value: AlternativeRevision = {
      ...makeAlternative(n, String(n * 100)),
      entityId: uid(5),
      revisionNo: i + 1,
      parentRevisionId: i ? uid(6) : null,
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_UNCONFIRMED' },
      components: makeAlternative(n).components.map((c) => ({
        ...c,
        id: uid(36),
        execution: {
          kind: 'calculation_run' as const,
          calculationRunId: uid(n + 200),
          scenarioRevisionId: uid(n + 210),
          resultHash: 'b'.repeat(64),
          classificationBindingRevisionIds: [],
        },
      })),
    }
    return { ...value, payloadHash: computeAlternativeRevisionHash(value) }
  })
  const owner = {
    ...caseRevision,
    alternativeRevisionIds: [uid(8), uid(6)],
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
  }
  owner.payloadHash = computeDecisionCaseRevisionHash(owner)
  const metadata = (v: typeof owner | AlternativeRevision, ownerKey: string): Row => ({
    id: v.id,
    [ownerKey]: v.entityId,
    organization_id: v.organizationId,
    data_mode: v.dataMode,
    revision_no: v.revisionNo,
    parent_revision_id: v.parentRevisionId,
    schema_version: v.schemaVersion,
    payload_hash: v.payloadHash,
    created_by: v.createdBy,
    created_at: new Date(v.createdAt),
    period_start: new Date(v.period.start),
    period_end: new Date(v.period.end),
    time_zone: v.period.timeZone,
    name: v.name,
    currency: v.currency,
    outcome_definition_revision_id: v.outcomeDefinitionRevisionId,
    requirement_revision_id: v.requirementRevisionId,
  })
  const altRows: Row[] = alternatives.map((v) => ({
    ...metadata(v, 'alternative_id'),
    payload: serializeAlternativeRevision(v),
    case_revision_id: v.caseRevisionId,
    change_type: v.changeType,
    synthetic_dependency: v.syntheticDependency,
  }))
  const caseRow = {
    ...metadata(owner, 'case_id'),
    payload: owner,
    state: owner.state,
    cost_basis: owner.costBasis,
    baseline_alternative_revision_id: owner.baselineAlternativeRevisionId,
    cost_boundary_revision_id: null,
    review_policy_revision_id: null,
    deadline: null,
  }
  const components = alternatives.flatMap((v) =>
    v.components.map((c) => ({
      alternative_revision_id: v.id,
      id: c.id,
      service_id: serviceRevision.entityId,
      service_revision_id: serviceRevision.id,
      execution_kind: c.execution!.kind,
      calculation_run_id:
        c.execution!.kind === 'calculation_run' ? c.execution!.calculationRunId : null,
      scenario_revision_id:
        c.execution!.kind === 'calculation_run' ? c.execution!.scenarioRevisionId : null,
      execution_result_hash: c.execution!.resultHash,
    })),
  )
  const costs = alternatives.flatMap((v) =>
    v.components.flatMap((c) =>
      c.costLines.map((l) => ({
        alternative_revision_id: v.id,
        component_id: c.id,
        id: l.id,
        economic_event_id: l.economicEventId,
        source_line_key: l.sourceLineKey,
        recognition_basis: l.recognitionBasis,
        inclusion: l.inclusion,
        included_in_economic_event_id: l.includedInEconomicEventId,
      })),
    ),
  )
  const state = { denied: false, missingChild: false, badChild: false, duplicateChild: false }
  const target = vi
    .spyOn(DrizzleDecisionTargetReader.prototype, 'readRevision')
    .mockResolvedValue({ type: 'service', revision: serviceRevision })
  const source = vi
    .spyOn(DrizzleEnterpriseFixedReferenceReader.prototype, 'readCalculationRun')
    .mockImplementation(async () => {
      if (state.denied) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return {
        classification: { status: 'classified', dataMode: 'demo', syntheticDependency: true },
      } as unknown as Awaited<
        ReturnType<DrizzleEnterpriseFixedReferenceReader['readCalculationRun']>
      >
    })
  const execute = vi.fn(async (statement: SQL): Promise<{ rows: Row[] }> => {
    const q = new PgDialect().sqlToQuery(statement),
      text = q.sql
    const correctScope =
      q.params.includes(decisionScope.organizationId) && q.params.includes(decisionScope.dataMode)
    if (!correctScope) return { rows: [] }
    if (text.includes('from enterprise_decision_alternative_revisions a join'))
      return { rows: [altRows[1]!, altRows[0]!] }
    if (text.includes('from enterprise_decision_alternative_revisions'))
      return { rows: altRows.filter((row) => q.params.includes(row.id)) }
    if (text.includes('from enterprise_decision_case_revisions')) return { rows: [caseRow] }
    if (text.includes('from enterprise_decision_case_alternatives'))
      return {
        rows: owner.alternativeRevisionIds.map((id, index) => ({
          alternative_revision_id: id,
          display_order: index,
        })),
      }
    if (text.includes('from enterprise_decision_case_service_targets'))
      return {
        rows: [{ service_id: serviceRevision.entityId, service_revision_id: serviceRevision.id }],
      }
    if (
      text.includes('from enterprise_decision_alternative_components') ||
      text.includes('from enterprise_decision_alternative_cost_refs') ||
      text.includes('from enterprise_decision_run_classification_refs')
    ) {
      const data = text.includes('from enterprise_decision_alternative_components')
        ? components
        : text.includes('from enterprise_decision_alternative_cost_refs')
          ? costs
          : []
      let selected = data.filter((row) => q.params.includes(row.alternative_revision_id))
      if (state.missingChild && data === costs) selected = []
      if (state.badChild && data === components)
        selected = selected.map((row) => ({ ...row, service_revision_id: uid(999) }))
      if (state.duplicateChild && data === costs && selected.length)
        selected = [...selected, selected[0]!]
      const batch = /alternative_revision_id\s+in\s*\(/i.test(text)
      return {
        rows: selected.map((row) =>
          batch
            ? row
            : Object.fromEntries(
                Object.entries(row).filter(([key]) => key !== 'alternative_revision_id'),
              ),
        ),
      }
    }
    throw new Error(`새 시험 SQL 미지원: ${text}`)
  })
  const repository = new DrizzleDecisionCaseRepository({ execute } as unknown as PlatformDatabase)
  const childQueries = () =>
    execute.mock.calls.filter(([q]) =>
      /from enterprise_decision_(alternative_components|run_classification_refs|alternative_cost_refs)/.test(
        new PgDialect().sqlToQuery(q).sql,
      ),
    )
  return { alternatives, owner, altRows, state, source, target, execute, repository, childQueries }
}
it('목록은 개별 고정 조회와 값·표시순서·서로 다른 개정 ID를 보존하며 child SELECT는3개입니다', async () => {
  const f = setup()
  const individual = await Promise.all(
    [uid(8), uid(6)].map((id) => f.repository.getAlternativeRevision(decisionScope, id)),
  )
  f.execute.mockClear()
  f.source.mockClear()
  f.target.mockClear()
  const list = await f.repository.listAlternativeRevisions(decisionScope, f.owner.id)
  expect(list).toEqual(individual)
  expect(list.map((v) => [v.id, v.entityId, v.revisionNo, v.payloadHash])).toEqual(
    [f.alternatives[1]!, f.alternatives[0]!].map((v) => [
      v.id,
      v.entityId,
      v.revisionNo,
      v.payloadHash,
    ]),
  )
  expect(f.childQueries()).toHaveLength(3)
  expect(f.source).toHaveBeenCalledTimes(2)
  expect(f.target).toHaveBeenCalledTimes(4)
  for (const [statement] of f.childQueries()) {
    const q = new PgDialect().sqlToQuery(statement)
    expect(q.params).toContain(decisionScope.organizationId)
    expect(q.params).toContain('demo')
    expect(q.params).toContain(uid(6))
    expect(q.params).toContain(uid(8))
  }
})
it('다른 조직·mode는 빈 목록이고 child 조회를 하지 않습니다', async () => {
  const f = setup()
  expect(
    await f.repository.listAlternativeRevisions(
      { ...decisionScope, organizationId: uid(999) },
      f.owner.id,
    ),
  ).toEqual([])
  expect(
    await f.repository.listAlternativeRevisions(
      { ...decisionScope, dataMode: 'customer' },
      f.owner.id,
    ),
  ).toEqual([])
  expect(f.childQueries()).toHaveLength(0)
})
it.each(['missingChild', 'badChild', 'duplicateChild'] as const)(
  '같은 목록의 %s도 원래 child 대사에서 거부합니다',
  async (reason) => {
    const f = setup()
    f.state[reason] = true
    await expect(
      f.repository.listAlternativeRevisions(decisionScope, f.owner.id),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  },
)
it('child 결과를 모아도 다음 호출의 component 원천 거부를 다시 확인합니다', async () => {
  const f = setup()
  await f.repository.listAlternativeRevisions(decisionScope, f.owner.id)
  f.state.denied = true
  await expect(
    f.repository.listAlternativeRevisions(decisionScope, f.owner.id),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(f.source).toHaveBeenCalledTimes(4)
})
it('ID와 metadata 열을 바꾸면 payload hash가 같아도 거부합니다', async () => {
  const f = setup()
  f.altRows[0]!.revision_no = 99
  await expect(
    f.repository.listAlternativeRevisions(decisionScope, f.owner.id),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
it.each(['id', 'scope', 'mode', 'case', 'duplicate'] as const)(
  '목록 원본의 %s 경계를 넘으면 관계 행을 다른 개정에 연결하지 않습니다',
  async (reason) => {
    const f = setup()
    if (reason === 'id') f.altRows[0]!.id = uid(999)
    if (reason === 'scope') f.altRows[0]!.organization_id = uid(999)
    if (reason === 'mode') f.altRows[0]!.data_mode = 'customer'
    if (reason === 'case') f.altRows[0]!.case_revision_id = uid(999)
    if (reason === 'duplicate') f.altRows[1] = f.altRows[0]!
    await expect(
      f.repository.listAlternativeRevisions(decisionScope, f.owner.id),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  },
)
