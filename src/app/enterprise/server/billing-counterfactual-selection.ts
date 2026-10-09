import type { BillingCounterfactualDraft } from '@/application/enterprise/dtos/demo-billing-counterfactual'
import {
  billingCounterfactualDraftIssue,
  counterfactualLineIds,
  emptyBillingCounterfactualDraft,
} from '@/application/enterprise/dtos/demo-billing-counterfactual'
import type {
  BillingCounterfactualBinding,
  BillingCounterfactualSelection,
} from '@/domain/enterprise/billing-counterfactual'

/** 화면 초안은 고정 ID만 전달합니다. 금액·hash·결과는 서버에서 해석합니다. */
export function billingCounterfactualSelection(
  draft: BillingCounterfactualDraft,
): BillingCounterfactualSelection | undefined {
  const issue = billingCounterfactualDraftIssue(draft)
  if (issue) throw new TypeError(issue)
  if (!draft.enabled) return undefined
  return {
    reproducedRunId: draft.reproducedRunId.trim().toLowerCase(),
    steps: draft.steps.map((step) => {
      const runId = step.runId.trim().toLowerCase(),
        lines = counterfactualLineIds(step.lineIds)
      return {
        factor: step.factor,
        runId: runId || null,
        ...(lines.length ? { selectedCostLineRevisionIds: lines } : {}),
      }
    }),
  }
}

export function billingCounterfactualDraftFromBinding(
  binding?: BillingCounterfactualBinding,
): BillingCounterfactualDraft {
  if (!binding) return emptyBillingCounterfactualDraft()
  return {
    enabled: true,
    reproducedRunId: binding.reproduced.runId,
    steps: binding.steps.map((step) => ({
      factor: step.factor,
      runId: step.run?.runId ?? '',
      lineIds: step.run?.costLines.map((line) => line.id).join(', ') ?? '',
    })),
  }
}
