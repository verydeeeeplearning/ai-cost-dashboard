import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { DecisionFollowupInfrastructureDependencies } from '@/infrastructure/db/decision-followup-ports'
import { ManageDecisionFollowupComparison } from '@/application/enterprise/use-cases/manage-decision-followup-comparison'
import { ManageDecisionValueAttribution } from '@/application/enterprise/use-cases/manage-decision-value-attribution'
import { RecordDecisionApplicationCoverage } from '@/application/enterprise/use-cases/record-decision-application-coverage'
const required = <T>(value: T | undefined): T => {
  if (!value) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  return value
}
/** 공통 observation transaction의 leaf만 전달하며 중첩 DB transaction을 만들지 않습니다. */
export function createDecisionFollowupServices(
  unitOfWork: EnterpriseObservationUnitOfWork,
  deps: DecisionFollowupInfrastructureDependencies & { readonly requestNow?: () => Date },
) {
  const comparisons = new ManageDecisionFollowupComparison({
    ...deps,
    writerEnabled: deps.capabilities.decisions,
    unitOfWork: {
      readSnapshot: (work) =>
        unitOfWork.readSnapshot((tx) => work(required(tx.followupComparisons))),
      writeSnapshot: (work) =>
        unitOfWork.writeSnapshot((tx) => work(required(tx.followupComparisons))),
    },
  })
  const attributions = new ManageDecisionValueAttribution({
    ...deps,
    writerEnabled: deps.capabilities.values,
    unitOfWork: {
      readSnapshot: (work) => unitOfWork.readSnapshot((tx) => work(required(tx.valueAttributions))),
      writeSnapshot: (work) =>
        unitOfWork.writeSnapshot((tx) => work(required(tx.valueAttributions))),
    },
  })
  const coverages = new RecordDecisionApplicationCoverage({
    ...deps,
    writerEnabled: deps.capabilities.decisions,
    unitOfWork: {
      readSnapshot: (work) =>
        unitOfWork.readSnapshot((tx) => work(required(tx.applicationCoverages))),
      writeSnapshot: (work) =>
        unitOfWork.writeSnapshot((tx) => work(required(tx.applicationCoverages))),
    },
  })
  return { comparisons, attributions, coverages }
}
