import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { DrizzleModelPerformancePublicationStore } from './model-performance-publication-store'
import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  replayLegacyPlanForArtifact,
  buildLegacyProjectionForArtifact,
  KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES,
} from '@/infrastructure/tca/legacy-projection-artifact-registry'
import type { LegacyPlanProjectionRepository } from '@/application/tca/ports/legacy-plan-projection-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
import { parseLegacyPlanProjection } from '@/infrastructure/persistence/legacy-plan-projection-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleLegacyPlanSourceReader } from './legacy-plan-source-reader'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { legacyPlanReplayDependencies } from './legacy-plan-replay-dependencies'

export class DrizzleLegacyPlanProjectionRepository implements LegacyPlanProjectionRepository {
  private readonly verified = new Map<string, LegacyPlanProjectionRecord>()
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private async verify(
    record: LegacyPlanProjectionRecord,
    purpose: 'integrity' | 'process',
    actorUserId = record.createdBy,
  ) {
    const value = parseLegacyPlanProjection(JSON.parse(JSON.stringify(record)))
    if (
      !KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES.some((hash) => hash === value.projectionArtifactHash)
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const sources = {
      services: new DrizzleBusinessServiceRepository(this.database),
      evidence: new DrizzleEnterpriseEvidenceRepository(this.database),
    }
    const original = await new DrizzleLegacyPlanSourceReader(this.database, sources).readRun(
      value,
      value.sourceRunId,
    )
    if (!original) throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      purpose === 'process' &&
      (original.projectStatus !== 'active' || original.scenarioStatus !== 'active')
    )
      throw new PlatformError('VALIDATION_FAILED', '보관된 계획으로 새 원장 행을 만들 수 없습니다.')
    const deps = {
      ...legacyPlanReplayDependencies(this.database, value, actorUserId, purpose),
      projectionArtifactHash: value.projectionArtifactHash,
    }
    const replay = await replayLegacyPlanForArtifact(
      value.projectionArtifactHash,
      value,
      original,
      value.selection,
      deps,
    )
    const regenerated = await buildLegacyProjectionForArtifact(
      value.projectionArtifactHash,
      original,
      replay,
      {
        id: value.id,
        createdBy: value.createdBy,
        createdAt: value.createdAt,
        periods: value.periods,
      },
      deps.hasher,
    )
    if (
      canonicalJson(JSON.parse(JSON.stringify(regenerated))) !==
      canonicalJson(JSON.parse(JSON.stringify(value)))
    )
      throw new PlatformError(
        'INTEGRITY_VIOLATION',
        '원래 실행을 재현한 출처 행과 고정 proof가 다릅니다.',
      )
    return value
  }
  async requiredAccessReferences(
    record: LegacyPlanProjectionRecord,
  ): Promise<readonly EnterpriseDataReference[]> {
    const refs: EnterpriseDataReference[] = [
      { kind: 'organization', organizationId: record.organizationId, dataKind: 'project' },
    ]
    const release = await this.database.execute(
      sql`select scope,organization_id,content_hash from reference_releases where id=${record.referenceSnapshot.releaseId}`,
    )
    const catalog = release.rows[0]
    if (!catalog || catalog.content_hash !== record.referenceSnapshot.contentHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (catalog.scope === 'organization') {
      if (catalog.organization_id !== record.organizationId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      refs.push({
        kind: 'organization',
        organizationId: record.organizationId,
        dataKind: 'organization_reference',
      })
    } else if (catalog.scope !== 'public') throw new PlatformError('INTEGRITY_VIOLATION')
    const revision = await this.database.execute(
      sql`select input from scenario_revisions where organization_id=${record.organizationId} and scenario_id=${record.scenarioId} and id=${record.scenarioRevisionId}`,
    )
    if (!revision.rows[0]) throw new PlatformError('INTEGRITY_VIOLATION')
    const input = scenarioInputSchema.parse(revision.rows[0].input)
    const performance = new DrizzleModelPerformancePublicationStore(this.database)
    for (const selection of input.references?.modelPerformanceSelections ?? []) {
      const located = await performance.locate(selection.snapshotId)
      if (located?.scope.kind === 'organization') {
        if (located.scope.organizationId !== record.organizationId)
          throw new PlatformError('INTEGRITY_VIOLATION')
        refs.push({
          kind: 'organization',
          organizationId: record.organizationId,
          dataKind: 'measurement',
        })
      }
    }
    return [...new Map(refs.map((ref) => [canonicalJson(ref), ref])).values()]
  }
  async requireCurrentReporting(record: LegacyPlanProjectionRecord, actorUserId: string) {
    const revision = await this.database.execute(
      sql`select input from scenario_revisions where organization_id=${record.organizationId} and scenario_id=${record.scenarioId} and id=${record.scenarioRevisionId}`,
    )
    if (!revision.rows[0]) throw new PlatformError('INTEGRITY_VIOLATION')
    const deps = legacyPlanReplayDependencies(this.database, record, actorUserId, 'internal_report')
    const input = deps.parseScenario(revision.rows[0].input)
    await deps.referenceData.getRelease(record.referenceSnapshot.releaseId)
    for (const pin of input.references?.modelPerformanceSelections ?? [])
      await deps.modelPerformance!.getSnapshot(pin.snapshotId, {
        organizationId: record.organizationId,
        actorUserId,
      })
  }
  async requireCurrentProcessing(record: LegacyPlanProjectionRecord, actorUserId: string) {
    const status = await this.database.execute(
      sql`select p.status as project_status,s.status as scenario_status,r.input from projects p join scenarios s on s.project_id=p.id and s.organization_id=p.organization_id join scenario_revisions r on r.scenario_id=s.id and r.organization_id=s.organization_id where p.organization_id=${record.organizationId} and p.id=${record.projectId} and s.id=${record.scenarioId} and r.id=${record.scenarioRevisionId} ${this.writable ? sql`for update of p,s` : sql``}`,
    )
    const row = status.rows[0]
    if (!row || row.project_status !== 'active' || row.scenario_status !== 'active')
      throw new PlatformError('VALIDATION_FAILED')
    const deps = legacyPlanReplayDependencies(this.database, record, actorUserId, 'process')
    const input = deps.parseScenario(row.input)
    await deps.referenceData.getRelease(record.referenceSnapshot.releaseId)
    for (const p of input.references?.modelPerformanceSelections ?? [])
      await deps.modelPerformance!.getSnapshot(p.snapshotId, {
        organizationId: record.organizationId,
        actorUserId,
      })
  }
  async insert(record: LegacyPlanProjectionRecord): Promise<void> {
    if (!this.writable) throw new Error('원장 계산 출처는 같은 쓰기 transaction에서만 저장합니다.')
    const p = await this.verify(record, 'process')
    await this.database.execute(
      sql`insert into tca_legacy_plan_projections (id,organization_id,data_mode,project_id,scenario_id,scenario_revision_id,source_run_id,selection,projection_artifact_hash,payload_hash,payload,created_by,created_at) values (${p.id},${p.organizationId},${p.dataMode},${p.projectId},${p.scenarioId},${p.scenarioRevisionId},${p.sourceRunId},${p.selection},${p.projectionArtifactHash},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdBy},${new Date(p.createdAt)})`,
    )
    for (const c of p.classificationRevisions)
      await this.database.execute(
        sql`insert into tca_legacy_projection_classifications (organization_id,data_mode,projection_id,registration_revision_id,registration_hash) values (${p.organizationId},${p.dataMode},${p.id},${c.id},${c.hash})`,
      )
    for (const r of p.rows)
      await this.database.execute(
        sql`insert into tca_legacy_projection_rows (organization_id,data_mode,projection_id,row_key,economic_event_id,payload) values (${p.organizationId},${p.dataMode},${p.id},${r.rowKey},${r.economicEventId},${JSON.stringify(r)}::jsonb)`,
      )
  }
  async getById(scope: EnterpriseScope, id: string): Promise<LegacyPlanProjectionRecord | null> {
    const result = await this.database.execute(
      sql`select * from tca_legacy_plan_projections where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    const row = result.rows[0]
    if (!row) return null
    const parsed = parseLegacyPlanProjection(row.payload)
    const cached = this.verified.get(parsed.id + ':' + parsed.payloadHash)
    const p = cached ?? (await this.verify(parsed, 'integrity'))
    if (
      row.id !== p.id ||
      row.organization_id !== p.organizationId ||
      row.data_mode !== p.dataMode ||
      row.project_id !== p.projectId ||
      row.scenario_id !== p.scenarioId ||
      row.scenario_revision_id !== p.scenarioRevisionId ||
      row.source_run_id !== p.sourceRunId ||
      row.selection !== p.selection ||
      row.projection_artifact_hash !== p.projectionArtifactHash ||
      row.payload_hash !== p.payloadHash ||
      row.created_by !== p.createdBy ||
      new Date(row.created_at as string | Date).getTime() !== Date.parse(p.createdAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = await this.database.execute(
      sql`select registration_revision_id,registration_hash from tca_legacy_projection_classifications where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and projection_id=${id}`,
    )
    const rows = await this.database.execute(
      sql`select row_key,economic_event_id,payload from tca_legacy_projection_rows where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and projection_id=${id}`,
    )
    if (
      refs.rows.length !== p.classificationRevisions.length ||
      rows.rows.length !== p.rows.length ||
      refs.rows.some(
        (r) =>
          !p.classificationRevisions.some(
            (c) => c.id === r.registration_revision_id && c.hash === r.registration_hash,
          ),
      ) ||
      rows.rows.some(
        (r) =>
          !p.rows.some(
            (v) =>
              v.rowKey === r.row_key &&
              v.economicEventId === r.economic_event_id &&
              canonicalJson(JSON.parse(JSON.stringify(v))) === canonicalJson(r.payload),
          ),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    this.verified.set(p.id + ':' + p.payloadHash, p)
    return p
  }
}
