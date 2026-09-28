import { PlatformDomainError } from '@/domain/platform/platform-error'
import type { BaselineSnapshot } from './baseline-snapshot'

export interface BudgetBaseline {
  readonly id: string
  readonly projectId: string
  readonly scenarioId: string
  readonly revisionId: string
  readonly runId: string
  readonly status: 'approved' | 'superseded' | 'withdrawn'
  readonly snapshot: BaselineSnapshot
  readonly previousBaselineId: string | null
  readonly approvedBy: string
  readonly approvedAt: Date
  readonly approvalReason: string
  readonly supersededBy: string | null
  readonly supersededAt: Date | null
  readonly withdrawnBy: string | null
  readonly withdrawnAt: Date | null
  readonly withdrawalReason: string | null
}

export function normalizeBaselineReason(reason: string): string {
  const normalized = reason.trim()
  if (normalized.length < 1 || normalized.length > 500)
    throw new PlatformDomainError('VALIDATION_FAILED', '사유는 1~500자로 입력한다.')
  return normalized
}

function assertApproved(baseline: BudgetBaseline): void {
  if (baseline.status !== 'approved')
    throw new PlatformDomainError(
      'INVALID_BASELINE_TRANSITION',
      '승인 상태의 예산만 대체하거나 철회할 수 있다.',
    )
}
export function supersedeBaseline(baseline: BudgetBaseline, id: string, at: Date): BudgetBaseline {
  assertApproved(baseline)
  return Object.freeze({ ...baseline, status: 'superseded', supersededBy: id, supersededAt: at })
}
export function withdrawBaseline(
  baseline: BudgetBaseline,
  userId: string,
  at: Date,
  reason: string,
): BudgetBaseline {
  assertApproved(baseline)
  return Object.freeze({
    ...baseline,
    status: 'withdrawn',
    withdrawnBy: userId,
    withdrawnAt: at,
    withdrawalReason: normalizeBaselineReason(reason),
  })
}
