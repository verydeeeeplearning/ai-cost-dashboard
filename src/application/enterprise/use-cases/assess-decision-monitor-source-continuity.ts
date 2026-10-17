import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assessDecisionMonitorContinuity,
  type DecisionMonitorEligibilityInterval,
} from '@/domain/enterprise/decision-monitor-continuity'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { ObservationReadPorts } from '../ports/observation-unit-of-work'
import type { DecisionFollowupSample } from '../dtos/decision-followup-sample'
import { PlatformError } from '@/application/platform/platform-errors'

/** 현재 head에서 검증된 개정 chain만 사용합니다. 기록이 없는 기간은 연속 정상으로 추정하지 않습니다. */
export async function assessDecisionMonitorSourceContinuity(
  tx: ObservationReadPorts,
  scope: EnterpriseScope,
  sample: DecisionFollowupSample,
  normalSince: string,
) {
  const unknown = {
    continuous: false as const,
    reasonCode: 'SOURCE_CONTINUITY_UNVERIFIED' as const,
  }
  if (!sample.observedAt || !tx.followupComparisons || !tx.applicationCoverages) return unknown
  const doc = await tx.followupComparisons.comparisons.getById(scope, sample.sourceComparisonId)
  if (!doc || doc.payloadHash !== sample.sourceComparisonHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const ids = new Set<string>(),
    selected = doc.selection
  for (const ledgerId of [
    selected.adjustedPlanLedgerRevisionId,
    selected.actualCostLedgerRevisionId,
  ]) {
    if (!ledgerId) continue
    const ledger = await tx.costLedgers.getLedgerRevision(scope, ledgerId)
    if (!ledger) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const line of ledger.lines)
      for (const ref of line.evidence) {
        if (ref.scope !== 'organization') continue
        if (ref.organizationId !== scope.organizationId || ref.dataMode !== scope.dataMode)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const evidence = await tx.evidence.getEvidence(
          { scope: 'organization', ...scope },
          ref.revisionId,
        )
        // 이전 내부 출처에 고정 E02 권리 이력이 없으면 연속 정상을 추정하지 않습니다.
        if (!evidence) return unknown
        ids.add(evidence.sourceRevisionId)
      }
  }
  if (selected.applicationCoverageRevisionId) {
    const coverage = await tx.applicationCoverages.coverages.getById(
      scope,
      selected.applicationCoverageRevisionId,
    )
    if (!coverage) throw new PlatformError('INTEGRITY_VIOLATION')
    ids.add(coverage.rightsSourceRevisionId)
  }
  for (const id of [
    selected.adjustedOutcomeDatasetRevisionId,
    selected.actualOutcomeDatasetRevisionId,
    selected.adjustedLaborDatasetRevisionId,
    selected.actualLaborDatasetRevisionId,
  ]) {
    if (!id) continue
    const dataset = await tx.measurements.getDatasetRevision(scope, id),
      input = dataset ? await tx.measurements.getImport(scope, dataset.sourceImportId) : null
    if (!input) throw new PlatformError('INTEGRITY_VIOLATION')
    ids.add(input.sourceRevisionId)
  }
  if (!ids.size) return unknown
  const context = { scope: 'organization' as const, ...scope },
    until = sample.observedAt
  for (const sourceId of ids) {
    const control = await tx.evidence.getSourceControl(context, sourceId)
    if (!control?.currentRightsRevisionId || !control.currentStateRevisionId) return unknown
    const rightsIntervals: DecisionMonitorEligibilityInterval[] = [],
      stateIntervals: DecisionMonitorEligibilityInterval[] = []
    let next = until,
      head: string | null = control.currentRightsRevisionId,
      count = 0
    while (head) {
      if (++count > 128) return unknown
      const rights = await tx.evidence.getRightsRevision(context, head)
      if (!rights || rights.sourceRevisionId !== sourceId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const start = rights.createdAt,
        end = next
      if (Date.parse(start) <= Date.parse(end)) {
        const boundaries = [start, end, rights.checkedAt, rights.validFrom, rights.validUntil]
          .filter(
            (v): v is string =>
              v !== null && Date.parse(v) >= Date.parse(start) && Date.parse(v) <= Date.parse(end),
          )
          .sort((a, b) => Date.parse(a) - Date.parse(b))
        for (let i = 0; i < boundaries.length - 1; i++) {
          const from = boundaries[i]!,
            to = boundaries[i + 1]!
          rightsIntervals.push({
            from,
            until: to,
            eligible: ['read', 'store', 'process'].every(
              (use) =>
                decideEnterpriseSourceUse(rights, use as 'read' | 'store' | 'process', from)
                  .allowed,
            ),
            evidenceRevisionIds: [rights.id],
          })
        }
      }
      next = start
      head = rights.parentRevisionId
    }
    const rights = assessDecisionMonitorContinuity(normalSince, until, rightsIntervals)
    if (!rights.continuous) return rights
    next = until
    head = control.currentStateRevisionId
    count = 0
    while (head) {
      if (++count > 128) return unknown
      const state = await tx.evidence.getSourceState(context, head)
      if (!state || state.sourceRevisionId !== sourceId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (Date.parse(state.createdAt) <= Date.parse(next))
        stateIntervals.push({
          from: state.createdAt,
          until: next,
          eligible: state.state === 'available',
          evidenceRevisionIds: [state.id],
        })
      next = state.createdAt
      head = state.parentRevisionId
    }
    const state = assessDecisionMonitorContinuity(normalSince, until, stateIntervals)
    if (!state.continuous) return state
  }
  return { continuous: true as const, reasonCode: null }
}
