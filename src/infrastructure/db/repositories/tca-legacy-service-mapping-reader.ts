import 'server-only'
import type { PlatformDatabase } from './platform-database'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { DrizzleLegacyPlanProjectionRepository } from './legacy-plan-projection-repository'
import { readLegacyServiceBindings } from '@/application/tca/legacy-service-mapping-access'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  allocatedLegacyCost,
  legacyServiceAllocation,
  readLegacyServiceAllocation,
} from '@/domain/tca/legacy-service-allocation'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type {
  LegacyPlanProjectionRecord,
  LegacyPlanProjectionRow,
} from '@/domain/tca/legacy-plan-projection'
import type { EnterpriseDataReference } from '@/application/enterprise/access'

export class DrizzleLegacyServiceMappingReader {
  constructor(private readonly db: PlatformDatabase) {}
  async fixed(
    boundary: CostBoundaryRevision,
    line: CostLineRevision,
    projection: LegacyPlanProjectionRecord,
    row: LegacyPlanProjectionRow,
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ) {
    const pin = readLegacyServiceAllocation(line.tags)
    if (!pin || line.origin !== 'engine_projection') throw new PlatformError('INTEGRITY_VIOLATION')
    const mapping = await readLegacyServiceBindings(
      boundary,
      pin.bindings,
      new DrizzleBusinessServiceRepository(this.db),
      new DrizzleEnterpriseEvidenceRepository(this.db),
      purpose,
      at,
    )
    const actual = legacyServiceAllocation(projection, row, boundary, mapping.bindings)
    if (canonicalJson(actual) !== canonicalJson(pin)) throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      share: pin.share,
      originalAmount: allocatedLegacyCost(row.calculation.cost, pin.share),
      references: mapping.references,
    }
  }
  async validate(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: 'integrity' | 'read' | 'process' | 'internal_report',
    at: string,
  ) {
    const refs: EnterpriseDataReference[] = []
    for (const line of lines) {
      if (!readLegacyServiceAllocation(line.tags)) continue
      const projection = line.sourceProjection
        ? await new DrizzleLegacyPlanProjectionRepository(this.db).getById(
            boundary,
            line.sourceProjection.projectionId,
          )
        : null
      const row = projection?.rows.find((r) => r.rowKey === line.sourceProjection?.rowKey)
      if (!projection || !row) throw new PlatformError('INTEGRITY_VIOLATION')
      refs.push(...(await this.fixed(boundary, line, projection, row, purpose, at)).references)
    }
    return refs
  }
}
