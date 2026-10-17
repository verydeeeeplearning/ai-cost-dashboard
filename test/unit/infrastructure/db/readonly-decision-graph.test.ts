import { expect, it, vi } from 'vitest'
import { sql, type SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { prepareReadonlyDecisionGraph } from '@/infrastructure/db/readonly-decision-graph'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
type Row = Record<string, unknown>
type Work = Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
const work = [
  { id: id(11), caseRevisionId: id(1), evaluationRunId: id(6) },
  { id: id(31), caseRevisionId: id(99), evaluationRunId: id(99) },
] as Work[]
function fixture() {
  const data: Record<string, Row[]> = {
    enterprise_decision_case_revisions: [
      {
        id: id(1),
        case_id: id(2),
        outcome_definition_revision_id: id(7),
        requirement_revision_id: id(8),
        payload: {
          invalid: 'not decoded early',
          alternativeRevisionIds: [id(3)],
          targets: [{ type: 'service', serviceId: id(4), serviceRevisionId: id(5) }],
        },
      },
    ],
    enterprise_decision_cases: [{ id: id(2), current_revision_id: id(1) }],
    enterprise_decision_evaluations: [
      {
        id: id(6),
        case_revision_id: id(1),
        format: 'ai-cost-dashboard/token-supply-chain-evaluation',
        payload: {
          invalid: true,
          inputManifest: { input: { scenarioIds: [id(18)] }, receipt: { jobId: id(13) } },
        },
      },
    ],
    tca_evaluations: [{ id: id(6), marker: 'TCA same UUID' }],
    observation_revisions: [
      { id: id(6), record_kind: 'economic_evaluation', marker: 'economic same UUID' },
    ],
    enterprise_work_signal_revisions: [],
    enterprise_decision_case_alternatives: [
      { case_revision_id: id(1), alternative_revision_id: id(3), display_order: 0 },
    ],
    enterprise_decision_case_service_targets: [
      { case_revision_id: id(1), service_id: id(4), service_revision_id: id(5) },
    ],
    enterprise_decision_alternative_revisions: [
      {
        id: id(3),
        case_revision_id: id(1),
        outcome_definition_revision_id: id(7),
        requirement_revision_id: id(8),
        payload: { workloadResultBindings: [{ result: { kind: 'dataset', revisionId: id(9) } }] },
      },
    ],
    enterprise_decision_alternative_components: [
      {
        alternative_revision_id: id(3),
        id: id(20),
        service_id: id(4),
        service_revision_id: id(5),
        execution_kind: null,
        calculation_run_id: null,
        scenario_revision_id: null,
        execution_result_hash: null,
      },
    ],
    enterprise_decision_run_classification_refs: [],
    enterprise_decision_alternative_cost_refs: [],
    enterprise_analysis_job_results: [
      { job_id: id(13), id: id(14), completed_revision_id: id(15), document: { invalid: true } },
    ],
    enterprise_workflow_revisions: [{ id: id(15), payload: { invalid: true } }],
    enterprise_decision_evaluation_alternatives: [],
    enterprise_decision_evaluation_tca_inputs: [],
    business_services: [{ id: id(4), current_revision_id: id(5) }],
    business_service_revisions: [
      {
        id: id(5),
        service_id: id(4),
        payload: { outcomeDefinitionRevisionIds: [id(7)], requirementRevisionId: id(8) },
      },
    ],
    business_service_outcome_definitions: [
      { service_revision_id: id(5), service_id: id(4), definition_revision_id: id(7) },
    ],
    business_service_requirements: [
      { service_revision_id: id(5), service_id: id(4), requirement_revision_id: id(8) },
    ],
    measurement_dataset_revisions: [
      { id: id(9), definition_revision_id: id(7), source_import_id: id(10) },
    ],
    workload_requirement_revisions: [
      { id: id(8), definition_revision_id: id(7), payload: { invalid: true } },
    ],
    outcome_definition_revisions: [{ id: id(7), payload: { invalid: true } }],
  }
  for (const values of Object.values(data))
    for (const row of values)
      Object.assign(row, { organization_id: scope.organizationId, data_mode: scope.dataMode })
  const queries: string[] = []
  const execute = vi.fn(async (statement: SQL) => {
    const query = new PgDialect().sqlToQuery(statement)
    queries.push(query.sql)
    const match = /from "([a-z_]+)".*and "([a-z_]+)" in/s.exec(query.sql)
    return {
      rows: match
        ? (data[match[1]!] ?? []).filter((row) => query.params.slice(2).includes(row[match[2]!]))
        : [],
    }
  })
  const database = { execute } as unknown as PlatformDatabase
  return { data, queries, execute, database, snapshot: createReadonlyQuerySnapshot(database) }
}

it('본문을 미리 검증하지 않고 실제 원시 행·빈 관계·평가 형식별 부재를 기존 SELECT에 공급합니다', async () => {
  const f = fixture()
  await prepareReadonlyDecisionGraph(f.snapshot.database, scope, work)
  const count = f.execute.mock.calls.length
  const caseRows = await f.snapshot.database.execute(
    sql`select * from enterprise_decision_case_revisions where id=${id(1)} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
  )
  expect(caseRows.rows[0]!.payload).toMatchObject({ invalid: 'not decoded early' })
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from enterprise_decision_case_revisions where id=${id(99)} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
    ).rows,
  ).toEqual([])
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from enterprise_decision_evaluations where id=${id(6)} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/decision-workflow-evaluation'`,
      )
    ).rows,
  ).toEqual([])
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id(6)} and format='ai-cost-dashboard/token-supply-chain-evaluation'`,
      )
    ).rows,
  ).toHaveLength(1)
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from tca_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id(6)}`,
      )
    ).rows[0]!.marker,
  ).toBe('TCA same UUID')
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from observation_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind=${'economic_evaluation'} and id=${id(6)}`,
      )
    ).rows[0]!.marker,
  ).toBe('economic same UUID')
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from enterprise_work_signal_revisions where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and workflow_revision_id=${id(11)}::uuid`,
      )
    ).rows,
  ).toEqual([])
  expect(
    (
      await f.snapshot.database.execute(
        sql`select component_id,binding_revision_id from enterprise_decision_run_classification_refs where alternative_revision_id=${id(3)} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by component_id,binding_revision_id`,
      )
    ).rows,
  ).toEqual([])
  expect(
    (
      await f.snapshot.database.execute(
        sql`select definition_revision_id from business_service_outcome_definitions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and service_id=${id(4)} and service_revision_id=${id(5)}`,
      )
    ).rows,
  ).toEqual([{ definition_revision_id: id(7) }])
  expect(
    (
      await f.snapshot.database.execute(
        sql`select * from enterprise_analysis_job_results where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and job_id=${id(13)}::uuid`,
      )
    ).rows,
  ).toHaveLength(1)
  expect(f.execute).toHaveBeenCalledTimes(count)
  expect(
    f.queries.every(
      (query) => !query.includes('raw_bytes') && !query.includes('enterprise_evidence_raw_blobs'),
    ),
  ).toBe(true)
  f.snapshot.close()
})

it.each(['scope', 'duplicate'] as const)(
  '일괄 point 응답의 %s 오류를 빈 결과로 숨기지 않습니다',
  async (kind) => {
    const f = fixture()
    const caseRow = f.data.enterprise_decision_case_revisions![0]!
    if (kind === 'scope') caseRow.organization_id = id(202)
    else f.data.enterprise_decision_case_revisions!.push({ ...caseRow })
    await expect(
      prepareReadonlyDecisionGraph(f.snapshot.database, scope, work),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    f.snapshot.close()
  },
)

it('안건 범위 밖의 대안 힌트를 scope 전체 point 조회의 부재로 확정하지 않습니다', async () => {
  const f = fixture()
  const foreign = {
    id: id(21),
    case_revision_id: id(22),
    organization_id: scope.organizationId,
    data_mode: scope.dataMode,
  }
  const payload = f.data.enterprise_decision_case_revisions![0]!.payload as Row
  payload.alternativeRevisionIds = [id(3), foreign.id]
  f.data.enterprise_decision_alternative_revisions!.push(foreign)
  const backend = f.execute.getMockImplementation()!
  f.execute.mockImplementation(async (statement) => {
    const query = new PgDialect().sqlToQuery(statement)
    if (
      query.sql.startsWith('select * from enterprise_decision_alternative_revisions where id=') &&
      query.params[0] === foreign.id
    )
      return { rows: [foreign] }
    return backend(statement)
  })
  await prepareReadonlyDecisionGraph(f.snapshot.database, scope, work)
  const count = f.execute.mock.calls.length
  const found = await f.snapshot.database.execute(
    sql`select * from enterprise_decision_alternative_revisions where id=${foreign.id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
  )
  expect(found.rows).toEqual([foreign])
  expect(f.execute).toHaveBeenCalledTimes(count + 1)
  f.snapshot.close()
})

it('정상 DB·쓰기와 새 snapshot은 준비 결과를 공유하지 않습니다', async () => {
  const f = fixture()
  await prepareReadonlyDecisionGraph(f.database, scope, work)
  expect(f.execute).not.toHaveBeenCalled()
  await prepareReadonlyDecisionGraph(f.snapshot.database, scope, work)
  const first = f.execute.mock.calls.length
  f.snapshot.close()
  const next = createReadonlyQuerySnapshot(f.database)
  await prepareReadonlyDecisionGraph(next.database, scope, work)
  expect(f.execute).toHaveBeenCalledTimes(first * 2)
  next.close()
})
