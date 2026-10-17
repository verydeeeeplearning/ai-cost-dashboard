import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import type { PlatformDatabase } from './repositories/platform-database'
import { primeReadonlyQueries, type ReadonlyQuerySeed } from './readonly-query-snapshot'

type Row = Record<string, unknown>
type Work = Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
const ids = (values: readonly unknown[]) => [
  ...new Set(values.filter(uuid).map((id) => id.toLowerCase())),
]
const object = (value: unknown): Row =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {}
const array = (value: unknown, maximum = 1000): unknown[] =>
  Array.isArray(value) && value.length <= maximum ? value : []
const pick = (row: Row, columns: readonly string[]) =>
  Object.fromEntries(columns.map((column) => [column, row[column]]))

/** 원시 행·관계만 읽습니다. 기존 getter의 payload/관계/현재 권한 검사는 소비할 때 실행합니다. */
export async function prepareReadonlyDecisionGraph(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  work: readonly Work[],
): Promise<void> {
  await primeReadonlyQueries(database, async (read) => {
    const seeds: ReadonlyQuerySeed[] = []
    const seed = (statement: SQL, rows: readonly Row[]) => {
      seeds.push({ statement, rows })
    }
    async function load(
      table: string,
      column: string,
      values: readonly unknown[],
      order: readonly string[] = [],
      point = false,
    ) {
      const requested = ids(values)
      const groups = new Map(requested.map((id) => [id, [] as Row[]]))
      const seen = new Set<string>()
      for (let start = 0; start < requested.length; start += 128) {
        const chunk = requested.slice(start, start + 128),
          allowed = new Set(chunk)
        const result = await read(
          sql`select * from ${sql.identifier(table)} where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and ${sql.identifier(column)} in (${sql.join(
            chunk.map((id) => sql`${id}::uuid`),
            sql`,`,
          )}) ${
            order.length
              ? sql`order by ${sql.join(
                  order.map((name) => sql.identifier(name)),
                  sql`,`,
                )}`
              : sql``
          }`,
        )
        for (const row of result.rows) {
          const owner = row[column]
          if (
            !uuid(owner) ||
            !allowed.has(owner.toLowerCase()) ||
            typeof row.organization_id !== 'string' ||
            row.organization_id.toLowerCase() !== scope.organizationId.toLowerCase() ||
            row.data_mode !== scope.dataMode ||
            (point && seen.has(owner.toLowerCase()))
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          seen.add(owner.toLowerCase())
          groups.get(owner.toLowerCase())!.push(row)
        }
      }
      return groups
    }
    const rows = (groups: Map<string, Row[]>) => [...groups.values()].flat()
    const at = (groups: Map<string, Row[]>, id: unknown) =>
      uuid(id) ? (groups.get(id.toLowerCase()) ?? []) : []
    const points = (groups: Map<string, Row[]>, query: (id: string) => SQL) => {
      for (const [id, values] of groups) seed(query(id), values)
    }
    const inputCaseIds = ids(work.map((row) => row.caseRevisionId)),
      inputEvaluationIds = ids(work.map((row) => row.evaluationRunId))
    const signals = await load(
      'enterprise_work_signal_revisions',
      'workflow_revision_id',
      work.map((row) => row.id),
      [],
      true,
    )
    points(
      signals,
      (id) =>
        sql`select * from enterprise_work_signal_revisions where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and workflow_revision_id=${id}::uuid`,
    )
    const signalDocuments = rows(signals).map((row) => object(row.document))
    const sourceIds = ids(
      signalDocuments.flatMap((doc) => [
        doc.conditionRevisionId,
        doc.causeRevisionId,
        ...array(doc.sources, 128).map((ref) => object(ref).revisionId),
      ]),
    )
    const targetIds = signalDocuments.map((doc) => doc.targetRevisionId)
    const observations = await load(
      'observation_revisions',
      'id',
      [...inputEvaluationIds, ...targetIds, ...sourceIds],
      [],
      true,
    )
    const evaluationIds = ids([
      ...inputEvaluationIds,
      ...targetIds,
      ...rows(observations).map((row) => object(row.payload).newEvaluationRunId),
    ])
    const missingObservationIds = evaluationIds.filter((id) => !observations.has(id))
    for (const [id, values] of await load(
      'observation_revisions',
      'id',
      missingObservationIds,
      [],
      true,
    ))
      observations.set(id, values)
    for (const [id, values] of observations) {
      const kinds = new Set([
        'economic_evaluation',
        'review_signal',
        'review_condition',
        ...values.flatMap((row) => (typeof row.record_kind === 'string' ? [row.record_kind] : [])),
      ])
      for (const kind of kinds)
        seed(
          sql`select * from observation_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and record_kind=${kind} and id=${id}`,
          values.filter((row) => row.record_kind === kind),
        )
    }
    const evaluations = await load('enterprise_decision_evaluations', 'id', evaluationIds, [], true)
    for (const [id, values] of evaluations) {
      seed(
        sql`select * from enterprise_decision_evaluations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/decision-workflow-evaluation'`,
        values.filter((row) => row.format === 'ai-cost-dashboard/decision-workflow-evaluation'),
      )
      seed(
        sql`select * from enterprise_decision_evaluations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/decision-evaluation'`,
        values.filter((row) => row.format === 'ai-cost-dashboard/decision-evaluation'),
      )
      seed(
        sql`select * from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} and format='ai-cost-dashboard/token-supply-chain-evaluation'`,
        values.filter((row) => row.format === 'ai-cost-dashboard/token-supply-chain-evaluation'),
      )
    }
    const tca = await load('tca_evaluations', 'id', evaluationIds, [], true)
    points(
      tca,
      (id) =>
        sql`select * from tca_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const caseIds = ids([...inputCaseIds, ...rows(evaluations).map((row) => row.case_revision_id)])
    const cases = await load('enterprise_decision_case_revisions', 'id', caseIds, [], true)
    points(
      cases,
      (id) =>
        sql`select * from enterprise_decision_case_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )

    const identities = await load(
      'enterprise_decision_cases',
      'id',
      rows(cases).map((row) => row.case_id),
      [],
      true,
    )
    points(
      identities,
      (id) =>
        sql`select * from enterprise_decision_cases where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const links = await load('enterprise_decision_case_alternatives', 'case_revision_id', caseIds, [
      'case_revision_id',
      'display_order',
    ])
    const targets = await load(
      'enterprise_decision_case_service_targets',
      'case_revision_id',
      caseIds,
      ['case_revision_id', 'service_id'],
    )
    const alternatives = await load(
      'enterprise_decision_alternative_revisions',
      'case_revision_id',
      caseIds,
      ['case_revision_id', 'id'],
    )
    const alternativeRows = rows(alternatives),
      byAlternativeId = new Map<string, Row>()
    for (const row of alternativeRows) {
      if (!uuid(row.id) || byAlternativeId.has(row.id.toLowerCase()))
        throw new PlatformError('INTEGRITY_VIOLATION')
      byAlternativeId.set(row.id.toLowerCase(), row)
    }
    const alternativeIds = ids([
      ...alternativeRows.map((row) => row.id),
      ...rows(links).map((row) => row.alternative_revision_id),
      ...rows(cases).flatMap((row) => array(object(row.payload).alternativeRevisionIds)),
    ])
    // case 조건에서 찾지 못한 힌트는 scope 전체에서도 없다고 단정하지 않습니다.
    for (const [id, row] of byAlternativeId)
      seed(
        sql`select * from enterprise_decision_alternative_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
        [row],
      )
    const components = await load(
      'enterprise_decision_alternative_components',
      'alternative_revision_id',
      alternativeIds,
      ['alternative_revision_id', 'id'],
    )
    const classifications = await load(
      'enterprise_decision_run_classification_refs',
      'alternative_revision_id',
      alternativeIds,
      ['alternative_revision_id', 'component_id', 'binding_revision_id'],
    )
    const costs = await load(
      'enterprise_decision_alternative_cost_refs',
      'alternative_revision_id',
      alternativeIds,
      ['alternative_revision_id', 'id'],
    )
    const componentColumns = [
      'id',
      'service_id',
      'service_revision_id',
      'execution_kind',
      'calculation_run_id',
      'scenario_revision_id',
      'execution_result_hash',
    ]
    const classificationColumns = ['component_id', 'binding_revision_id']
    const costColumns = [
      'component_id',
      'id',
      'economic_event_id',
      'source_line_key',
      'recognition_basis',
      'inclusion',
      'included_in_economic_event_id',
    ]
    const list = (
      groups: Map<string, Row[]>,
      owners: readonly string[],
      columns: readonly string[],
    ) => owners.flatMap((id) => at(groups, id).map((row) => pick(row, columns)))
    for (const id of alternativeIds) {
      seed(
        sql`select id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash from enterprise_decision_alternative_components where alternative_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by id`,
        list(components, [id], componentColumns),
      )
      seed(
        sql`select component_id,binding_revision_id from enterprise_decision_run_classification_refs where alternative_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by component_id,binding_revision_id`,
        list(classifications, [id], classificationColumns),
      )
      seed(
        sql`select component_id,id,economic_event_id,source_line_key,recognition_basis,inclusion,included_in_economic_event_id from enterprise_decision_alternative_cost_refs where alternative_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by id`,
        list(costs, [id], costColumns),
      )
    }
    const linked = (caseId: string) =>
      at(links, caseId).flatMap((link) => {
        const row = uuid(link.alternative_revision_id)
          ? byAlternativeId.get(link.alternative_revision_id.toLowerCase())
          : undefined
        return row &&
          typeof row.case_revision_id === 'string' &&
          row.case_revision_id.toLowerCase() === caseId
          ? [row]
          : []
      })
    for (const id of caseIds) {
      seed(
        sql`select alternative_revision_id,display_order from enterprise_decision_case_alternatives where case_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by display_order`,
        at(links, id).map((row) => pick(row, ['alternative_revision_id', 'display_order'])),
      )
      seed(
        sql`select service_id,service_revision_id from enterprise_decision_case_service_targets where case_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by service_id`,
        at(targets, id).map((row) => pick(row, ['service_id', 'service_revision_id'])),
      )
      const values = linked(id)
      seed(
        sql`select a.* from enterprise_decision_alternative_revisions a join enterprise_decision_case_alternatives r on r.alternative_revision_id=a.id and r.case_revision_id=a.case_revision_id and r.organization_id=a.organization_id and r.data_mode=a.data_mode where a.case_revision_id=${id} and a.organization_id=${scope.organizationId} and a.data_mode=${scope.dataMode} order by r.display_order`,
        values,
      )
      if (!values.length) continue
      const requested = sql.join(
        values.map((row) => sql`${row.id}`),
        sql`, `,
      )
      const orderedIds = values.map((row) => String(row.id).toLowerCase()).sort()
      seed(
        sql`
      select alternative_revision_id,id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash
      from enterprise_decision_alternative_components where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,id`,
        list(components, orderedIds, ['alternative_revision_id', ...componentColumns]),
      )
      seed(
        sql`
      select alternative_revision_id,component_id,binding_revision_id
      from enterprise_decision_run_classification_refs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,component_id,binding_revision_id`,
        list(classifications, orderedIds, ['alternative_revision_id', ...classificationColumns]),
      )
      seed(
        sql`
      select alternative_revision_id,component_id,id,economic_event_id,source_line_key,recognition_basis,inclusion,included_in_economic_event_id
      from enterprise_decision_alternative_cost_refs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and alternative_revision_id in (${requested}) order by alternative_revision_id,id`,
        list(costs, orderedIds, ['alternative_revision_id', ...costColumns]),
      )
    }

    const receiptJobIds = rows(evaluations).map(
      (row) => object(object(object(row.payload).inputManifest).receipt).jobId,
    )
    const results = await load('enterprise_analysis_job_results', 'job_id', receiptJobIds, [], true)
    points(
      results,
      (id) =>
        sql`select * from enterprise_analysis_job_results where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and job_id=${id}::uuid`,
    )
    const workflow = await load(
      'enterprise_workflow_revisions',
      'id',
      rows(results).map((row) => row.completed_revision_id),
      [],
      true,
    )
    points(
      workflow,
      (id) =>
        sql`select * from enterprise_workflow_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const evaluationAlternatives = await load(
      'enterprise_decision_evaluation_alternatives',
      'evaluation_run_id',
      evaluationIds,
      ['evaluation_run_id', 'alternative_revision_id'],
    )
    const evaluationTca = await load(
      'enterprise_decision_evaluation_tca_inputs',
      'evaluation_run_id',
      evaluationIds,
      ['evaluation_run_id', 'alternative_revision_id', 'tca_run_id'],
    )
    for (const row of rows(evaluations)) {
      if (!uuid(row.id) || !uuid(row.case_revision_id)) continue
      const id = row.id,
        caseId = row.case_revision_id
      const matches = (value: Row) =>
        typeof value.case_revision_id === 'string' &&
        value.case_revision_id.toLowerCase() === caseId.toLowerCase()
      seed(
        sql`select alternative_revision_id from enterprise_decision_evaluation_alternatives where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and evaluation_run_id=${id} and case_revision_id=${caseId} order by alternative_revision_id`,
        at(evaluationAlternatives, id)
          .filter(matches)
          .map((value) => pick(value, ['alternative_revision_id'])),
      )
      seed(
        sql`select alternative_revision_id from enterprise_decision_evaluation_alternatives where evaluation_run_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_revision_id=${caseId} order by alternative_revision_id`,
        at(evaluationAlternatives, id)
          .filter(matches)
          .map((value) => pick(value, ['alternative_revision_id'])),
      )
      seed(
        sql`select alternative_revision_id,tca_run_id,tca_fingerprint from enterprise_decision_evaluation_tca_inputs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and evaluation_run_id=${id} and case_revision_id=${caseId} order by alternative_revision_id,tca_run_id`,
        at(evaluationTca, id)
          .filter(matches)
          .map((value) =>
            pick(value, ['alternative_revision_id', 'tca_run_id', 'tca_fingerprint']),
          ),
      )
    }

    const targetHints = rows(cases).flatMap((row) => array(object(row.payload).targets).map(object))
    const serviceIds = [
      ...rows(targets).map((row) => row.service_id),
      ...rows(components).map((row) => row.service_id),
      ...targetHints.map((target) => (target.type === 'service' ? target.serviceId : null)),
      ...signalDocuments.map((doc) => doc.serviceId),
      ...rows(observations).map((row) => row.service_id),
    ]
    const services = await load('business_services', 'id', serviceIds, [], true)
    points(
      services,
      (id) =>
        sql`select * from business_services where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const serviceRevisionIds = [
      ...rows(targets).map((row) => row.service_revision_id),
      ...rows(components).map((row) => row.service_revision_id),
      ...targetHints.map((target) => (target.type === 'service' ? target.serviceRevisionId : null)),
      ...rows(services).map((row) => row.current_revision_id),
    ]
    const serviceRevisions = await load(
      'business_service_revisions',
      'id',
      serviceRevisionIds,
      [],
      true,
    )
    points(
      serviceRevisions,
      (id) =>
        sql`select * from business_service_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const serviceOutcomes = await load(
      'business_service_outcome_definitions',
      'service_revision_id',
      serviceRevisionIds,
    )
    const serviceRequirements = await load(
      'business_service_requirements',
      'service_revision_id',
      serviceRevisionIds,
    )
    for (const row of rows(serviceRevisions)) {
      if (!uuid(row.id) || !uuid(row.service_id)) continue
      const id = row.id,
        serviceId = row.service_id
      const matches = (value: Row) =>
        typeof value.service_id === 'string' &&
        value.service_id.toLowerCase() === serviceId.toLowerCase()
      seed(
        sql`select definition_revision_id from business_service_outcome_definitions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and service_id=${serviceId} and service_revision_id=${id}`,
        at(serviceOutcomes, id)
          .filter(matches)
          .map((value) => pick(value, ['definition_revision_id'])),
      )
      seed(
        sql`select requirement_revision_id from business_service_requirements where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and service_id=${serviceId} and service_revision_id=${id}`,
        at(serviceRequirements, id)
          .filter(matches)
          .map((value) => pick(value, ['requirement_revision_id'])),
      )
    }
    const allBindings = alternativeRows.flatMap((row) =>
      array(object(row.payload).workloadResultBindings, 100).map(object),
    )
    const datasetIds = allBindings.map((binding) =>
      object(binding.result).kind === 'dataset' ? object(binding.result).revisionId : null,
    )
    const datasets = await load('measurement_dataset_revisions', 'id', datasetIds, [], true)
    points(
      datasets,
      (id) =>
        sql`select * from measurement_dataset_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const requirementIds = [
      ...rows(cases).map((row) => row.requirement_revision_id),
      ...alternativeRows.map((row) => row.requirement_revision_id),
      ...rows(serviceRevisions).map((row) => object(row.payload).requirementRevisionId),
      ...rows(serviceRequirements).map((row) => row.requirement_revision_id),
    ]
    const requirements = await load(
      'workload_requirement_revisions',
      'id',
      requirementIds,
      [],
      true,
    )
    points(
      requirements,
      (id) =>
        sql`select * from workload_requirement_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const definitionIds = [
      ...rows(cases).map((row) => row.outcome_definition_revision_id),
      ...alternativeRows.map((row) => row.outcome_definition_revision_id),
      ...rows(serviceRevisions).flatMap((row) =>
        array(object(row.payload).outcomeDefinitionRevisionIds),
      ),
      ...rows(serviceOutcomes).map((row) => row.definition_revision_id),
      ...rows(requirements).map((row) => row.definition_revision_id),
      ...rows(datasets).map((row) => row.definition_revision_id),
    ]
    const definitions = await load('outcome_definition_revisions', 'id', definitionIds, [], true)
    points(
      definitions,
      (id) =>
        sql`select * from outcome_definition_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )

    // 기존 원천 힌트 SELECT도 실제 행에서 준비하여 같은 자료를 다시 읽지 않습니다.
    for (let start = 0; start < inputCaseIds.length; start += 128) {
      const chunk = inputCaseIds.slice(start, start + 128)
      seed(
        sql`select a.payload->'workloadResultBindings' as bindings from enterprise_decision_alternative_revisions a join enterprise_decision_case_alternatives r on r.alternative_revision_id=a.id and r.case_revision_id=a.case_revision_id and r.organization_id=a.organization_id and r.data_mode=a.data_mode where a.organization_id=${scope.organizationId} and a.data_mode=${scope.dataMode} and a.case_revision_id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
        chunk.flatMap((id) =>
          linked(id).map((row) => ({
            bindings: object(row.payload).workloadResultBindings ?? null,
          })),
        ),
      )
    }
    for (let start = 0; start < inputEvaluationIds.length; start += 128) {
      const chunk = inputEvaluationIds.slice(start, start + 128)
      seed(
        sql`select payload#>'{inputManifest,input,scenarioIds}' as scenarios from enterprise_decision_evaluations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and format='ai-cost-dashboard/token-supply-chain-evaluation' and id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
        chunk.flatMap((id) =>
          at(evaluations, id)
            .filter((row) => row.format === 'ai-cost-dashboard/token-supply-chain-evaluation')
            .map((row) => ({
              scenarios:
                object(object(object(row.payload).inputManifest).input).scenarioIds ?? null,
            })),
        ),
      )
    }
    return seeds
  })
}
