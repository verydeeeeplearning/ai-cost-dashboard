import 'server-only'
import type { LegacyPlanReplayReader } from '@/application/tca/ports/legacy-plan-replay-reader'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import type { PlatformDatabase } from './platform-database'
import { DrizzleLegacyPlanSourceReader } from './legacy-plan-source-reader'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { legacyPlanReplayDependencies } from './legacy-plan-replay-dependencies'
export class DrizzleLegacyPlanReplayReader implements LegacyPlanReplayReader {
  constructor(private readonly db: PlatformDatabase) {}
  async read(
    scope: EnterpriseScope,
    sourceRunId: string,
    selection: 'selected' | 'baseline',
    actorUserId: string,
  ) {
    const source = await new DrizzleLegacyPlanSourceReader(this.db, {
      services: new DrizzleBusinessServiceRepository(this.db),
      evidence: new DrizzleEnterpriseEvidenceRepository(this.db),
    }).readRun(scope, sourceRunId)
    if (!source) return null
    const replay = await replayFixedLegacyPlan(
      scope,
      source,
      selection,
      legacyPlanReplayDependencies(this.db, scope, actorUserId, 'process'),
    )
    return {
      source,
      replay,
      input: legacyPlanReplayDependencies(this.db, scope, actorUserId, 'process').parseScenario(
        source.revision.input,
      ),
    }
  }
}
