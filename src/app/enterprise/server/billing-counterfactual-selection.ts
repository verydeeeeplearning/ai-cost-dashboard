import type {
  BillingCounterfactualBinding,
  BillingCounterfactualSelection,
} from '@/domain/enterprise/billing-counterfactual'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import {
  type BillingCounterfactualDraft,
  emptyBillingCounterfactualDraft,
  billingCounterfactualDraftIssue,
  counterfactualLineIds,
} from '@/application/enterprise/dtos/demo-billing-counterfactual'
export function billingCounterfactualSelection(
  draft: BillingCounterfactualDraft,
): BillingCounterfactualSelection | undefined {
  const issue = billingCounterfactualDraftIssue(draft)
  if (issue) throw new Error(issue)
  if (!draft.enabled) return undefined
  return {
    reproducedRunId: draft.reproducedRunId.trim().toLowerCase(),
    steps: draft.steps.map((step) => {
      const lines = counterfactualLineIds(step.lineIds)
      return {
        factor: step.factor,
        runId: step.runId.trim().toLowerCase() || null,
        ...(lines.length ? { selectedCostLineRevisionIds: lines } : {}),
      }
    }),
  }
}
export function restoreBillingCounterfactualDraft(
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
/** 현재 read projection을 다시 조회한다. 이 확인이 신규 process 권한을 대신하지 않는다. */
export async function readAccessibleCounterfactualRuns(
  scope: EnterpriseScopeDto,
  selection: BillingCounterfactualSelection,
  client: Pick<EnterpriseTcaApiClient, 'read'>,
  signal: AbortSignal,
) {
  const ids = [
    ...new Set([
      selection.reproducedRunId,
      ...selection.steps.flatMap((step) => (step.runId ? [step.runId] : [])),
    ]),
  ]
  const pins = []
  for (const id of ids) {
    signal.throwIfAborted()
    const view = await client.read(scope, id, signal),
      document = view.document
    signal.throwIfAborted()
    if (
      view.runId !== id ||
      view.organizationId !== scope.organizationId ||
      view.dataMode !== scope.dataMode ||
      view.access !== 'available' ||
      !document ||
      document.version !== 3 ||
      view.fingerprint !== document.fingerprint ||
      document.scenario.tca.organizationId !== scope.organizationId ||
      document.scenario.tca.dataMode !== scope.dataMode
    )
      throw new Error('현재 읽기가 허용된 같은 조직의 고정 TC 실행이 필요합니다.')
    pins.push({ runId: view.runId, fingerprint: view.fingerprint })
  }
  return pins
}
