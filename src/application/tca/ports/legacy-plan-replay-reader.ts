import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ClassifiedLegacyPlanSource } from './legacy-plan-source-reader'
import type { replayFixedLegacyPlan } from '../legacy-plan-replay'
export interface LegacyPlanReplayReader {
  read(
    scope: EnterpriseScope,
    sourceRunId: string,
    selection: 'selected' | 'baseline',
    actorUserId: string,
  ): Promise<{
    input: ScenarioInput
    source: ClassifiedLegacyPlanSource
    replay: Awaited<ReturnType<typeof replayFixedLegacyPlan>>
  } | null>
}
