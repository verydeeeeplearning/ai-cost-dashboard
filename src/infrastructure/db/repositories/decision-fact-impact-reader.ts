import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  DecisionFactImpactReader,
  DecisionFactImpact,
} from '@/application/enterprise/ports/decision-fact-impact-reader'
import { MAX_DECISION_FACT_IMPACTS } from '@/application/enterprise/ports/decision-fact-impact-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFactCostPin } from '@/domain/tca/decision-fact-cost-source'
import type { PlatformDatabase } from './platform-database'

export class DrizzleDecisionFactImpactReader implements DecisionFactImpactReader {
  constructor(private readonly database: PlatformDatabase) {}
  async find(
    scope: EnterpriseScope,
    pins: readonly DecisionFactCostPin[],
  ): Promise<readonly DecisionFactImpact[]> {
    assertEnterpriseScope(scope)
    if (pins.length === 0) return []
    if (pins.length > 256) throw new PlatformError('PAYLOAD_TOO_LARGE')
    const result = await this.database.execute(sql`
      with requested as (select value from jsonb_array_elements(${JSON.stringify(pins)}::jsonb)), matched as (
        select l.id, l.boundary_revision_id from tca_cost_line_revisions l
        where l.organization_id=${scope.organizationId}::uuid and l.data_mode=${scope.dataMode}
        and exists (
          select 1 from jsonb_array_elements(
            jsonb_build_array(l.payload->'sourceDecisionFact'->'fact') ||
            coalesce(l.payload->'sourceDecisionFact'->'dependencies','[]'::jsonb) ||
            coalesce(l.payload->'sourceDecisionFact'->'history','[]'::jsonb)
          ) ref join requested pin on ref->>'sourceId'=pin.value->>'sourceId' and ref->>'sourceRecordKey'=pin.value->>'sourceRecordKey'
          and ref->>'sourceRevision'=pin.value->>'sourceRevision' and ref->>'payloadHash'=pin.value->>'payloadHash'
        )
      ), snapshot_matches as (
        select s.ledger_revision_id id,s.boundary_revision_id,'pinned_input'::text relation
        from enterprise_decision_input_snapshots s
        where s.organization_id=${scope.organizationId}::uuid and s.data_mode=${scope.dataMode}
        and exists (select 1 from (
          select value ref from jsonb_array_elements(s.document->'inputManifest'->'dependencies')
          union all
          select r.value from jsonb_array_elements(s.document->'inputManifest'->'lineages') lineage
          cross join lateral jsonb_array_elements(lineage.value->'revisions') r
        ) refs join requested pin
          on refs.ref->>'sourceId'=pin.value->>'sourceId' and refs.ref->>'sourceRecordKey'=pin.value->>'sourceRecordKey'
          and refs.ref->>'sourceRevision'=pin.value->>'sourceRevision' and refs.ref->>'payloadHash'=pin.value->>'payloadHash')
        union
        select s.ledger_revision_id id,s.boundary_revision_id,'awaited_input'::text relation
        from enterprise_decision_input_snapshots s
        where s.organization_id=${scope.organizationId}::uuid and s.data_mode=${scope.dataMode}
        and exists (select 1 from (
          select value ref from jsonb_array_elements(s.document->'missingDependencies')
          union all
          select parent.value||jsonb_build_object('sourceId',lineage.value->'revisions'->0->>'sourceId')
          from jsonb_array_elements(s.document->'inputManifest'->'lineages') lineage
          cross join lateral jsonb_array_elements(lineage.value->'missingParents') parent
        ) refs join requested pin
          on refs.ref->>'sourceId'=pin.value->>'sourceId' and refs.ref->>'sourceRecordKey'=pin.value->>'sourceRecordKey'
          and refs.ref->>'sourceRevision'=pin.value->>'sourceRevision')
      ), ledgers as (
        select distinct m.ledger_revision_id id, m.boundary_revision_id,'pinned_input'::text relation from tca_ledger_lines m
        join matched l on l.id=m.line_revision_id and l.boundary_revision_id=m.boundary_revision_id
        where m.organization_id=${scope.organizationId}::uuid and m.data_mode=${scope.dataMode}
        union select id,boundary_revision_id,relation from snapshot_matches
      ), tca as (
        select t.id, t.boundary_revision_id, t.ledger_revision_id,l.relation from tca_evaluations t
        join ledgers l on l.id=t.ledger_revision_id and l.boundary_revision_id=t.boundary_revision_id
        where t.organization_id=${scope.organizationId}::uuid and t.data_mode=${scope.dataMode}
      ), impacts as (
        select 'line' kind, id, boundary_revision_id, null::uuid ledger_revision_id, null::uuid case_id,
          null::uuid case_revision_id, null::boolean current_case_revision, null::boolean archived,'pinned_input'::text relation from matched
        union
        select 'ledger',id,boundary_revision_id,id,null,null,null,null,relation from ledgers
        union
        select 'tca',id,boundary_revision_id,ledger_revision_id,null,null,null,null,relation from tca
        union
        select 'evaluation',e.id,t.boundary_revision_id,t.ledger_revision_id,c.id,r.id,
          c.current_revision_id=r.id,c.archived_at is not null,t.relation
        from enterprise_decision_evaluation_tca_inputs i join tca t on t.id=i.tca_run_id
        join enterprise_decision_evaluations e on e.id=i.evaluation_run_id
          and e.organization_id=i.organization_id and e.data_mode=i.data_mode and e.case_revision_id=i.case_revision_id
        join enterprise_decision_case_revisions r on r.id=e.case_revision_id
          and r.organization_id=e.organization_id and r.data_mode=e.data_mode
        join enterprise_decision_cases c on c.id=r.case_id and c.organization_id=r.organization_id and c.data_mode=r.data_mode
        where i.organization_id=${scope.organizationId}::uuid and i.data_mode=${scope.dataMode}
      ) select * from impacts order by kind,id,boundary_revision_id,ledger_revision_id,relation limit ${MAX_DECISION_FACT_IMPACTS + 1}
    `)
    const rows = result.rows as Record<string, unknown>[]
    if (rows.length > MAX_DECISION_FACT_IMPACTS) throw new PlatformError('PAYLOAD_TOO_LARGE')
    return rows.map((row) => ({
      kind: row.kind as DecisionFactImpact['kind'],
      relation: row.relation as DecisionFactImpact['relation'],
      id: String(row.id),
      boundaryRevisionId: String(row.boundary_revision_id),
      ledgerRevisionId: row.ledger_revision_id === null ? null : String(row.ledger_revision_id),
      caseId: row.case_id === null ? null : String(row.case_id),
      caseRevisionId: row.case_revision_id === null ? null : String(row.case_revision_id),
      currentCaseRevision: row.current_case_revision as boolean | null,
      archived: row.archived as boolean | null,
    }))
  }
}
