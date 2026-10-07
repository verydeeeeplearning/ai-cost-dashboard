import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { WorkloadMappingRepository } from '@/application/enterprise/ports/workload-mapping-repository'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import {
  workloadRegistrationSchema,
  workloadMappingHash,
} from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import { serviceWorkloadBindingSchema } from '@/infrastructure/persistence/business-service-schema'
import type { PlatformDatabase } from './platform-database'
import {
  fixedWorkloadScenarioInput,
  workloadIso as iso,
  workloadSameId as same,
} from './workload-mapping-support'
export type WorkloadMappingSources = Pick<EnterpriseReadPorts, 'services' | 'evidence'>
export class DrizzleWorkloadMappingRepository implements WorkloadMappingRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly sources?: WorkloadMappingSources,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  private source() {
    if (!this.sources) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return this.sources
  }
  async readScenarioSource(
    scope: EnterpriseScope,
    input: { projectId: string; scenarioRevisionId: string },
  ) {
    const rows = await this.database.execute(
      sql`select r.input,r.input_hash,r.id as revision_id,s.id as scenario_id,s.latest_revision_id as current_revision_id,s.latest_revision_number as generation,s.status as scenario_status,p.status as project_status from scenario_revisions r join scenarios s on s.organization_id=r.organization_id and s.id=r.scenario_id join projects p on p.organization_id=s.organization_id and p.id=s.project_id where r.organization_id=${scope.organizationId} and r.id=${input.scenarioRevisionId} and s.project_id=${input.projectId}`,
    )
    const r = rows.rows[0]
    if (!r) return null
    const parsed = fixedWorkloadScenarioInput(r.input, r.input_hash)
    const mapped = await this.database.execute(
      sql`select project_workload_id,template_workload_id from project_workload_mappings where organization_id=${scope.organizationId} and project_id=${input.projectId} and scenario_revision_id=${input.scenarioRevisionId} and data_mode=${scope.dataMode}`,
    )
    if (
      !['active', 'archived'].includes(String(r.project_status)) ||
      !['active', 'archived'].includes(String(r.scenario_status))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      ...scope,
      projectId: input.projectId,
      scenarioId: String(r.scenario_id),
      scenarioRevisionId: String(r.revision_id),
      scenarioHeadRevisionId: r.current_revision_id === null ? null : String(r.current_revision_id),
      scenarioGeneration: Number(r.generation),
      inputHash: String(r.input_hash),
      projectStatus: r.project_status as 'active' | 'archived',
      scenarioStatus: r.scenario_status as 'active' | 'archived',
      templateWorkloadIds: parsed.workloads.map((w) => w.workloadId),
      registeredWorkloads: mapped.rows.map((v) => ({
        projectWorkloadId: String(v.project_workload_id),
        templateWorkloadId: String(v.template_workload_id),
      })),
    }
  }
  async getBinding(scope: EnterpriseScope, id: string) {
    const rows = await this.database.execute(
        sql`select * from service_workload_bindings where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      ),
      r = rows.rows[0]
    return r
      ? serviceWorkloadBindingSchema.parse({
          id: r.id,
          ...scope,
          projectId: r.project_id,
          projectWorkloadId: r.project_workload_id,
          scenarioRevisionId: r.scenario_revision_id,
          currentRevisionId: r.current_revision_id,
          generation: r.generation,
          createdBy: r.created_by,
          createdAt: iso(r.created_at),
          updatedAt: iso(r.updated_at),
          archivedAt: r.archived_at === null ? null : iso(r.archived_at),
        })
      : null
  }
  async getRegistration(scope: EnterpriseScope, workloadId: string, scenarioRevisionId: string) {
    const rows = await this.database.execute(
        sql`select * from project_workload_registration_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and project_workload_id=${workloadId} and scenario_revision_id=${scenarioRevisionId}`,
      ),
      row = rows.rows[0]
    if (!row) return null
    const parsed = workloadRegistrationSchema.safeParse(row.payload)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const r = parsed.data
    const expected = {
      id: r.id,
      organization_id: r.organizationId,
      data_mode: r.dataMode,
      project_id: r.projectId,
      project_workload_id: r.projectWorkloadId,
      scenario_revision_id: r.scenarioRevisionId,
      scenario_id: r.scenarioId,
      scenario_head_revision_id: r.scenarioHeadRevisionId,
      source_input_hash: r.sourceInputHash,
      payload_hash: r.payloadHash,
      created_by: r.createdBy,
    }
    if (
      Object.entries(expected).some(([k, v]) => row[k] !== v) ||
      iso(row.created_at) !== r.createdAt ||
      workloadMappingHash(r) !== r.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const s = await this.readScenarioSource(scope, {
        projectId: r.projectId,
        scenarioRevisionId: r.scenarioRevisionId,
      }),
      source = await this.source().services.getProjectWorkload(
        scope,
        workloadId,
        scenarioRevisionId,
      )
    if (
      !s ||
      !source ||
      s.inputHash !== r.sourceInputHash ||
      !same(s.scenarioId, r.scenarioId) ||
      !s.templateWorkloadIds.includes(r.templateWorkloadId) ||
      canonicalJson(source.quantity) !==
        canonicalJson({
          ...r.quantity,
          period: {
            ...r.quantity.period,
            start: iso(r.quantity.period.start),
            end: iso(r.quantity.period.end),
          },
        }) ||
      source.templateWorkloadId !== r.templateWorkloadId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const head = await this.database.execute(
      sql`select id from scenario_revisions where organization_id=${r.organizationId} and scenario_id=${r.scenarioId} and id=${r.scenarioHeadRevisionId}`,
    )
    if (head.rows.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
    return r
  }
  async saveRegistration(input: Parameters<WorkloadMappingRepository['saveRegistration']>[0]) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const r = workloadRegistrationSchema.parse(input)
    if (workloadMappingHash(r) !== r.payloadHash) throw new PlatformError('INTEGRITY_VIOLATION')
    // 같은 트랜잭션에서 head를 재확인하고 실패하면 원천 identity도 rollback한다.
    await this.database.execute(
      sql`select s.id from scenarios s join projects p on p.organization_id=s.organization_id and p.id=s.project_id where s.organization_id=${r.organizationId} and s.id=${r.scenarioId} and p.id=${r.projectId} for share of s,p`,
    )
    const s = await this.readScenarioSource(r, {
        projectId: r.projectId,
        scenarioRevisionId: r.scenarioRevisionId,
      }),
      source = await this.source().services.getProjectWorkload(
        r,
        r.projectWorkloadId,
        r.scenarioRevisionId,
      )
    if (!s || !source) throw new PlatformError('NOT_FOUND')
    if (
      !same(s.scenarioId, r.scenarioId) ||
      !same(s.scenarioHeadRevisionId, r.scenarioHeadRevisionId) ||
      s.inputHash !== r.sourceInputHash
    )
      throw new PlatformError('STALE_REVISION')
    if (
      s.projectStatus !== 'active' ||
      s.scenarioStatus !== 'active' ||
      !s.templateWorkloadIds.includes(r.templateWorkloadId) ||
      source.templateWorkloadId !== r.templateWorkloadId ||
      canonicalJson(source.quantity) !==
        canonicalJson({
          ...r.quantity,
          period: {
            ...r.quantity.period,
            start: iso(r.quantity.period.start),
            end: iso(r.quantity.period.end),
          },
        })
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (await this.getRegistration(r, r.projectWorkloadId, r.scenarioRevisionId))
      throw new PlatformError('REVISION_CONFLICT')
    await this.database.execute(
      sql`insert into project_workload_registration_revisions (id,organization_id,data_mode,project_id,project_workload_id,scenario_revision_id,scenario_id,scenario_head_revision_id,source_input_hash,payload_hash,payload,created_by,created_at) values (${r.id},${r.organizationId},${r.dataMode},${r.projectId},${r.projectWorkloadId},${r.scenarioRevisionId},${r.scenarioId},${r.scenarioHeadRevisionId},${r.sourceInputHash},${r.payloadHash},${JSON.stringify(r)}::jsonb,${r.createdBy},${new Date(r.createdAt)})`,
    )
  }
  async validateEvidence(
    scope: EnterpriseScope,
    refs: readonly EnterpriseEvidenceRef[],
    targets: readonly string[],
    purpose: 'read' | 'process',
  ) {
    const result: EnterpriseDataReference[] = []
    const covered = new Set<string>()
    for (const ref of refs) {
      if (ref.scope === 'organization') assertSameEnterpriseScope(scope, ref)
      // applicability는 조직 대상이므로 공개 evidence에도 조직 적용 판단을 읽는다.
      const rows = await this.database.execute(
          sql`select target_revision_id from enterprise_applicability_revisions where scope_key=${enterpriseEvidenceScopeKey({ scope: 'organization', ...scope })} and id=${ref.applicabilityRevisionId}`,
        ),
        target = rows.rows[0]?.target_revision_id
      if (
        typeof target !== 'string' ||
        (targets.length > 0 && !targets.some((t) => same(t, target)))
      )
        throw new PlatformError('VALIDATION_FAILED')
      const b = await this.source().evidence.readFixedEvidenceBinding(
        { scope: 'organization', ...scope },
        ref.revisionId,
        ref.applicabilityRevisionId,
        target,
      )
      if (
        !b ||
        b.applicability.target.type !== 'business_service' ||
        enterpriseEvidenceScopeKey(b.evidence.context) !==
          enterpriseEvidenceScopeKey(
            ref.scope === 'public' ? { scope: 'public' } : { scope: 'organization', ...scope },
          ) ||
        !['exact', 'compatible'].includes(b.applicability.status) ||
        b.evidence.provenance.sourceKind !== ref.dataType
      )
        throw new PlatformError('VALIDATION_FAILED')
      await this.source().evidence.requireCurrentRights(
        b.source.context,
        b.source.id,
        purpose === 'read'
          ? ['read']
          : this.writable
            ? ['read', 'store', 'process']
            : ['read', 'process'],
        this.now(),
      )
      covered.add(target.toLowerCase())
      result.push(
        ref.scope === 'public'
          ? { kind: 'public' }
          : {
              kind: 'organization',
              organizationId: scope.organizationId,
              dataKind:
                ref.dataType === 'telemetry' || ref.dataType === 'labor_record'
                  ? 'measurement'
                  : ref.dataType === 'organization_invoice'
                    ? 'billing'
                    : ref.dataType === 'commercial_contract'
                      ? 'commercial_contract'
                      : 'organization_reference',
            },
      )
    }
    if (targets.some((t) => !covered.has(t.toLowerCase())))
      throw new PlatformError('VALIDATION_FAILED')
    return result
  }
}
