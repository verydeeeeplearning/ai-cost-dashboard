import {
  BILLING_VARIANCE_ORDER,
  type BillingVarianceFactor,
} from '@/domain/enterprise/billing-scope-comparison'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'

/** 화면 입력 상태다. 금액·결과 문서·고정 hash를 브라우저에서 만들지 않는다. */
export interface BillingCounterfactualDraft {
  readonly enabled: boolean
  readonly reproducedRunId: string
  readonly steps: readonly {
    readonly factor: BillingVarianceFactor
    readonly runId: string
    readonly lineIds: string
  }[]
}
export const billingFactorLabels: Readonly<Record<BillingVarianceFactor, string>> = {
  scope: '범위',
  demand: '수요',
  model_mix: '모델 구성',
  price: '가격',
  operations: '운영',
  fx: '환율',
  tax_credits: '세금·크레딧',
}
export const emptyBillingCounterfactualDraft = (): BillingCounterfactualDraft => ({
  enabled: false,
  reproducedRunId: '',
  steps: BILLING_VARIANCE_ORDER.map((factor) => ({ factor, runId: '', lineIds: '' })),
})
const validId = (raw: string) => {
  try {
    assertEnterpriseUuid(raw.trim())
    return true
  } catch {
    return false
  }
}
export const counterfactualLineIds = (raw: string) =>
  raw
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)

/** 폼 문법만 확인한다. 요인 전이·동일 원천·현재 이용권은 서버가 재검증한다. */
export function billingCounterfactualDraftIssue(draft: BillingCounterfactualDraft): string | null {
  if (!draft.enabled) return null
  if (!validId(draft.reproducedRunId)) return '재현 고정 TC 실행 ID가 필요합니다.'
  if (
    draft.steps.length !== 7 ||
    draft.steps.some((step, i) => step.factor !== BILLING_VARIANCE_ORDER[i])
  )
    return '고정 반사실 7단계 순서를 유지해 주세요.'
  let missing = false
  for (const step of draft.steps) {
    const runId = step.runId.trim(),
      lines = counterfactualLineIds(step.lineIds)
    if (!runId) {
      missing = true
      if (lines.length) return '선택 비용행은 고정 실행 ID가 있어야 합니다.'
      continue
    }
    if (missing) return '미선택 단계 뒤의 실행은 연결할 수 없습니다.'
    if (!validId(runId))
      return billingFactorLabels[step.factor] + ' 단계의 고정 실행 ID를 확인해 주세요.'
    if (lines.length > 5000 || lines.some((id) => !validId(id)))
      return '선택 비용행 고정 개정 ID를 확인해 주세요.'
    if (new Set(lines).size !== lines.length) return '선택 비용행 ID의 중복을 제거해 주세요.'
  }
  return null
}
