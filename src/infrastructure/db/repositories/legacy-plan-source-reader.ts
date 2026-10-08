import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  LegacyPlanSourceReader,
  ClassifiedLegacyPlanSource,
} from '@/application/tca/ports/legacy-plan-source-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { PlatformDatabase } from './platform-database'
import type { WorkloadMappingSources } from './workload-mapping-repository'
import { DrizzleWorkloadMappingRepository } from './workload-mapping-repository'
import { DrizzleRunRepository } from './run-repository'
import { DrizzleRevisionRepository } from './revision-repository'
import { fixedWorkloadScenarioInput, workloadSameId as same } from './workload-mapping-support'

/** 호출자의 read/write snapshot을 공유하며, 조회에서 등록·원본 head를 변경하지 않는다. */
export class DrizzleLegacyPlanSourceReader implements LegacyPlanSourceReader {
  private readonly mappings: DrizzleWorkloadMappingRepository
  constructor(
    private readonly database: PlatformDatabase,
    sources: WorkloadMappingSources,
  ) {
    this.mappings = new DrizzleWorkloadMappingRepository(database, false, sources)
  }
  async readRun(
    scope: EnterpriseScope,
    sourceRunId: string,
  ): Promise<ClassifiedLegacyPlanSource | null> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(sourceRunId)
    const linked = await this.database.execute(sql`
      select s.project_id,s.id as scenario_id,s.status as scenario_status,p.status as project_status,r.id as revision_id
      from calculation_runs c
      join scenario_revisions r on r.organization_id=c.organization_id and r.id=c.revision_id
      join scenarios s on s.organization_id=r.organization_id and s.id=r.scenario_id
      join projects p on p.organization_id=s.organization_id and p.id=s.project_id
      where c.organization_id=${scope.organizationId} and c.id=${sourceRunId}
        and c.calculation_kind='report'
    `)
    const row = linked.rows[0]
    if (!row) return null
    if (
      !['active', 'archived'].includes(String(row.project_status)) ||
      !['active', 'archived'].includes(String(row.scenario_status))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const [run, revision] = await Promise.all([
      new DrizzleRunRepository(this.database).findInOrganizations(sourceRunId, [
        scope.organizationId,
      ]),
      new DrizzleRevisionRepository(this.database).findInOrganizations(String(row.revision_id), [
        scope.organizationId,
      ]),
    ])
    if (!run || !revision || !same(revision.scenarioId, row.scenario_id))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const input = fixedWorkloadScenarioInput(revision.input, revision.inputHash)
    const registered = await this.database.execute(sql`
      select r.project_workload_id,m.template_workload_id
      from project_workload_registration_revisions r
      join project_workload_mappings m on m.organization_id=r.organization_id and m.data_mode=r.data_mode
        and m.project_id=r.project_id and m.scenario_revision_id=r.scenario_revision_id
        and m.project_workload_id=r.project_workload_id
      where r.organization_id=${scope.organizationId} and r.data_mode=${scope.dataMode}
        and r.project_id=${String(row.project_id)} and r.scenario_revision_id=${revision.id}
    `)
    if (registered.rows.length !== input.workloads.length) return null
    const byTemplate = new Map(
      registered.rows.map((r) => [String(r.template_workload_id), String(r.project_workload_id)]),
    )
    if (byTemplate.size !== registered.rows.length) throw new PlatformError('INTEGRITY_VIOLATION')
    const classifications = []
    for (const workload of input.workloads) {
      const id = byTemplate.get(workload.workloadId)
      if (!id) return null
      const classification = await this.mappings.getRegistration(scope, id, revision.id)
      if (
        !classification ||
        !same(classification.projectId, row.project_id) ||
        classification.templateWorkloadId !== workload.workloadId ||
        classification.sourceInputHash !== revision.inputHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      classifications.push(classification)
    }
    return {
      scope: { organizationId: scope.organizationId, dataMode: scope.dataMode },
      projectId: String(row.project_id),
      scenarioId: String(row.scenario_id),
      revision,
      run,
      classifications,
      projectStatus: row.project_status as 'active' | 'archived',
      scenarioStatus: row.scenario_status as 'active' | 'archived',
    }
  }
}
