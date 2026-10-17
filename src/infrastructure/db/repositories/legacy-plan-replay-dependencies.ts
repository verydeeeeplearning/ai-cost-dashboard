import 'server-only'
import { sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { LegacyReplayDependencies } from '@/application/tca/legacy-plan-replay'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import { LEGACY_PLAN_PROJECTION_ARTIFACT_HASH } from '@/application/tca/legacy-plan-projection-artifact'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { modelPerformanceDocumentOf } from '@/infrastructure/reference-data/published-model-performance-repository'
import { parseModelPerformanceSnapshot } from '@/infrastructure/reference-data/json-model-performance-repository'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
  createBundledModelPerformanceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'
import { DrizzleModelPerformancePublicationStore } from './model-performance-publication-store'
import type { PlatformDatabase } from './platform-database'
const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}
/** 내부 proof 복원은 고정 원문만 대사한다. 신규 처리에서는 별도 현재 철회 상태를 다시 검사한다. */
export function legacyPlanReplayDependencies(
  database: PlatformDatabase,
  scope: EnterpriseScope,
  actorUserId: string,
  purpose: 'integrity' | 'process' | 'internal_report',
): LegacyReplayDependencies {
  const readRelease = async (releaseId: string) => {
    const result =
      await database.execute(sql`select r.*,m.manifest->>'schemaVersion' as identity_version,
   exists(select 1 from catalog_release_withdrawals w where w.release_id=r.id) as withdrawn
   from reference_releases r left join catalog_release_manifests m on m.release_id=r.id
   where r.id=${releaseId} and (r.scope='public' or (r.scope='organization' and r.organization_id=${scope.organizationId}))`)
    const row = result.rows[0]
    if (
      !row ||
      row.status !== 'published' ||
      (await hasher.sha256Hex(canonicalJson(row.content))) !== row.content_hash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (purpose !== 'integrity' && row.withdrawn === true)
      throw new PlatformError(
        'VALIDATION_FAILED',
        '철회된 기준정보로 새 원장 행을 만들 수 없습니다.',
      )
    const context: CatalogReadContext =
      row.scope === 'public'
        ? { kind: 'public' }
        : { kind: 'organization', organizationId: scope.organizationId, actorUserId }
    const content = row.content as Record<string, unknown>
    const published =
      content.schemaVersion === 3 || row.identity_version === '2'
        ? await new DbCatalogPublicationRepository(database, context).readFixedDataForIntegrity(
            releaseId,
          )
        : null
    const parsed = parseReferenceRelease(row.content)
    if (parsed.releaseId !== releaseId) throw new PlatformError('INTEGRITY_VIOLATION')
    const release: ReferenceRelease =
      published?.modelRevisions === undefined
        ? parsed
        : Object.freeze({ ...parsed, modelRevisions: published.modelRevisions })
    return { row, release }
  }
  const performance = new DrizzleModelPerformancePublicationStore(database)
  return {
    hasher,
    projectionArtifactHash: LEGACY_PLAN_PROJECTION_ARTIFACT_HASH,
    catalogMetadata: {
      get: async (id) => {
        const { row } = await readRelease(id)
        return {
          releaseId: id,
          scope: row.scope as 'public' | 'organization',
          status: 'published' as const,
          contentHash: String(row.content_hash),
          loadedAt: new Date(row.loaded_at as string | Date).toISOString(),
        }
      },
    },
    referenceData: {
      getRelease: async (id) => (await readRelease(id)).release,
      listReleases: async () => {
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      },
      getDefaultReleaseId: async () => {
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      },
    },
    benchmarks: createBundledBenchmarkRepository(),
    candidates: createBundledCandidateRepository(),
    performanceContext: { organizationId: scope.organizationId, actorUserId },
    modelPerformance: {
      getSnapshot: async (id) => {
        if (!id) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        const located = await performance.locate(id)
        if (!located) return createBundledModelPerformanceRepository().getSnapshot(id)
        if (
          located.scope.kind === 'organization' &&
          located.scope.organizationId.toLowerCase() !== scope.organizationId.toLowerCase()
        )
          throw new PlatformError('NOT_FOUND')
        const publication = await performance.find(located.scope, located.publicationId)
        if (!publication) throw new PlatformError('INTEGRITY_VIOLATION')
        if (purpose !== 'integrity' && publication.withdrawal !== null)
          throw new PlatformError(
            'VALIDATION_FAILED',
            '철회 성능으로 새 원장 행을 만들 수 없습니다.',
          )
        const snapshot = await parseModelPerformanceSnapshot(
          id,
          modelPerformanceDocumentOf(publication),
        )
        if (snapshot.schemaVersion === 3) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        return snapshot
      },
    },
    parseScenario: (raw) => scenarioInputSchema.parse(raw),
    parseResult: parseResultDocument,
  }
}
