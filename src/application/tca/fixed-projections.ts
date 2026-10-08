import { assertLegacyPlanProjection } from '@/domain/tca/legacy-plan-projection'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
import type { LegacyPlanProjectionRepository } from './ports/legacy-plan-projection-repository'
import type { TcaProjectionBindingManifest } from './documents'
export interface TcaFixedProjection {
  readonly lineRevisionId: string
  readonly projection: LegacyPlanProjectionRecord
}
export async function readTcaProjectionBindings(
  reader: Pick<LegacyPlanProjectionRepository, 'getById'>,
  lines: readonly CostLineRevision[],
): Promise<readonly TcaFixedProjection[]> {
  const result: TcaFixedProjection[] = []
  for (const line of lines)
    if (line.sourceProjection !== undefined) {
      const p = await reader.getById(line, line.sourceProjection.projectionId)
      if (!p) throw new PlatformError('INTEGRITY_VIOLATION')
      result.push({ lineRevisionId: line.id, projection: p })
    }
  return result
}
export function projectionManifestForLines(
  lines: readonly CostLineRevision[],
  fixed: readonly TcaFixedProjection[],
): readonly TcaProjectionBindingManifest[] {
  const result: TcaProjectionBindingManifest[] = []
  const used = new Set<TcaFixedProjection>()
  for (const line of lines) {
    if (line.sourceProjection === undefined) continue
    const matches = fixed.filter(
      (f) =>
        f.lineRevisionId === line.id && f.projection.id === line.sourceProjection!.projectionId,
    )
    if (matches.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
    const f = matches[0]!,
      p = f.projection
    assertLegacyPlanProjection(p)
    assertSameEnterpriseScope(line, p)
    const row = p.rows.find((r) => r.rowKey === line.sourceProjection!.rowKey)
    if (!row || used.has(f) || row.economicEventId !== line.economicEventId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    used.add(f)
    result.push({
      lineRevisionId: line.id,
      projection: { id: p.id, hash: p.payloadHash, artifactHash: p.projectionArtifactHash },
      rowKey: row.rowKey,
      economicEventId: row.economicEventId,
      source: {
        runId: p.sourceRunId,
        scenarioRevisionId: p.scenarioRevisionId,
        inputHash: p.nativeInputHash,
        resultHash: p.sourceResultHash,
        documentHash: p.sourceDocumentHash,
        manifestHash: p.sourceManifestHash,
      },
      classifications: row.classificationRevisionIds.map((id) => {
        const c = p.classificationRevisions.find((r) => r.id === id)
        if (!c) throw new PlatformError('INTEGRITY_VIOLATION')
        return { id: c.id, hash: c.hash }
      }),
    })
  }
  if (used.size !== fixed.length) throw new PlatformError('INTEGRITY_VIOLATION')
  return result
}
