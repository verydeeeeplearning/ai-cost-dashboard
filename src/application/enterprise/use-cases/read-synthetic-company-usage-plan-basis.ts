import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionFollowupComparisonDocument } from '../dtos/decision-followup-comparison'
import type { SyntheticCompanyUsagePlanBasis } from '../dtos/synthetic-company-usage-plan-basis'
import type { ObservationReadPorts } from '../ports/observation-unit-of-work'
import type { PrepareSyntheticCompanySettings } from './prepare-synthetic-company-settings'
import {
  SYNTHETIC_COMPANY_PROFILE_KEY,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '../dtos/synthetic-company-settings'

/** 고정 비교의 조정 원장에 명시된 E02 회사 설정만 조회합니다. 원래 계획이나 다른 설정을 추측하지 않습니다. */
export async function readSyntheticCompanyUsagePlanBasis(
  c: RequestContext,
  document: DecisionFollowupComparisonDocument,
  tx: ObservationReadPorts,
  settings: Pick<PrepareSyntheticCompanySettings, 'readInSnapshot'>,
): Promise<SyntheticCompanyUsagePlanBasis | null> {
  const id = document.selection.adjustedPlanLedgerRevisionId
  if (!id) return null
  const ledger = await tx.costLedgers.getLedgerRevision(document, id)
  if (!ledger) throw new PlatformError('NOT_FOUND')
  const candidates = ledger.lines.filter((line) => line.tags.includes('SYNTHETIC_USAGE_PLAN'))
  if (!candidates.length) return null
  if (candidates.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
  const pin = candidates[0]!.sourceLineKey.match(/^company-usage-plan:([0-9a-f-]{36})$/)
  if (!pin) throw new PlatformError('INTEGRITY_VIOLATION')
  const selection = await tx.evaluations.getDecisionRecord(document, document.decisionRecordId)
  if (!selection?.selectedAlternativeRevisionId) throw new PlatformError('NOT_FOUND')
  const evidence = await tx.evidence.getEvidence(
    { scope: 'organization', organizationId: document.organizationId, dataMode: document.dataMode },
    pin[1]!,
  )
  if (
    !evidence ||
    evidence.measurementBoundary === null ||
    evidence.method !== 'synthetic-company-fixed-execution-configuration/1'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  let profileKey: unknown
  try {
    profileKey = (JSON.parse(evidence.measurementBoundary) as { profileKey?: unknown }).profileKey
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  if (
    profileKey !== SYNTHETIC_COMPANY_PROFILE_KEY &&
    profileKey !== LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const fixed = await settings.readInSnapshot(
    c,
    {
      organizationId: document.organizationId,
      dataMode: document.dataMode,
      caseId: document.caseId,
      decisionRecordId: document.decisionRecordId,
      evaluationRunId: document.evaluationRunId,
      evaluationFingerprint: document.evaluationFingerprint,
      alternativeRevisionId: selection.selectedAlternativeRevisionId,
      profileKey,
    },
    tx,
  )
  const plan = fixed?.settings.profile.usagePlan
  if (!fixed || !plan || fixed.evidenceRevisionId !== pin[1])
    throw new PlatformError('INTEGRITY_VIOLATION')
  const adoptedAt = fixed.settings.preparedAt
  if (!adoptedAt) throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    sourceEvidenceRevisionId: fixed.evidenceRevisionId,
    sourceEvidenceHash: fixed.evidenceHash,
    ledgerRevisionId: id,
    declaredAt: plan.declaredAt,
    adoptedAt,
    partialScope: plan.partialScope,
    currency: plan.currency,
    monthlyAmount: plan.monthlyAmount,
    period: fixed.settings.profile.commercial.period,
    syntheticDependency: true,
  }
}
