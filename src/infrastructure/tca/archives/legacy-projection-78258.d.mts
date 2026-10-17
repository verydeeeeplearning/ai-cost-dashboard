import type { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import type { buildLegacyPlanProjection } from '@/application/tca/build-legacy-plan-projection'
import type { projectLegacyPlanCostLines } from '@/application/tca/project-legacy-plan-cost-lines'
export const replayArchivedLegacyPlan: typeof replayFixedLegacyPlan
export const buildArchivedLegacyPlanProjection: typeof buildLegacyPlanProjection
export const projectArchivedLegacyPlanCostLines: typeof projectLegacyPlanCostLines
