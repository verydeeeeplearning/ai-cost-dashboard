import { describe, expect, it, vi } from 'vitest'
import { emptyBillingCounterfactualDraft } from '@/application/enterprise/dtos/demo-billing-counterfactual'
import {
  billingCounterfactualSelection,
  restoreBillingCounterfactualDraft,
  readAccessibleCounterfactualRuns,
} from '@/app/enterprise/server/billing-counterfactual-selection'
import {
  nativeId,
  nativeScope,
  nativeTcView,
} from '../../../support/enterprise-ui-native-selections'
describe('typed 반사실 선택과 현재 읽기', () => {
  it('v1은 optional 연결을 생략하고 입력7개를 실행 ID·선택 비용행만으로 제출한다', () => {
    const draft = emptyBillingCounterfactualDraft()
    expect(billingCounterfactualSelection(draft)).toBeUndefined()
    const selected = billingCounterfactualSelection({
      ...draft,
      enabled: true,
      reproducedRunId: nativeTcView.runId,
      steps: draft.steps.map((step, i) =>
        i ? step : { ...step, runId: nativeTcView.runId, lineIds: nativeId(804) },
      ),
    })
    expect(selected?.steps[0]).toEqual({
      factor: 'scope',
      runId: nativeTcView.runId,
      selectedCostLineRevisionIds: [nativeId(804)],
    })
    expect(selected?.steps.slice(1).every((step) => step.runId === null)).toBe(true)
    expect(Object.keys(selected ?? {})).toEqual(['reproducedRunId', 'steps'])
    expect(() => billingCounterfactualSelection({ ...draft, enabled: true })).toThrow()
  })
  it('선택 실행의 중복 read를 줄이고 restricted·타조직·지문 불일치는 저장 전 거부한다', async () => {
    const steps = emptyBillingCounterfactualDraft().steps.map((step) => ({
      factor: step.factor,
      runId: nativeTcView.runId,
    }))
    const selected = { reproducedRunId: nativeTcView.runId, steps },
      signal = new AbortController().signal
    const read = vi.fn(async () => nativeTcView)
    await readAccessibleCounterfactualRuns(nativeScope, selected, { read }, signal)
    expect(read).toHaveBeenCalledTimes(1)
    for (const view of [
      { ...nativeTcView, access: 'restricted' as const, document: null },
      { ...nativeTcView, organizationId: nativeId(222) },
      { ...nativeTcView, fingerprint: '0'.repeat(64) },
    ])
      await expect(
        readAccessibleCounterfactualRuns(nativeScope, selected, { read: async () => view }, signal),
      ).rejects.toThrow()
  })
  it('고정 binding 복원은 저장된 run/cost line만 사용하며 engine·hash·금액을 draft에 복제하지 않는다', () => {
    const pin = {
      runId: nativeTcView.runId,
      inputHash: 'a'.repeat(64),
      resultHash: 'b'.repeat(64),
      fingerprint: nativeTcView.fingerprint,
      boundary: { id: nativeId(801), payloadHash: 'a'.repeat(64) },
      ledger: { id: nativeId(803), payloadHash: 'a'.repeat(64) },
      costLines: [{ id: nativeId(804), payloadHash: 'a'.repeat(64) }],
    }
    const draft = restoreBillingCounterfactualDraft({
      format: 'billing-counterfactual/1',
      engineVersion: 'tca-1.0.0',
      engineArtifactHash: 'a'.repeat(64),
      policyVersion: 'tca-recognition/1',
      syntheticDependency: true,
      reproduced: pin,
      steps: emptyBillingCounterfactualDraft().steps.map((step, i) => ({
        factor: step.factor,
        run: i ? null : pin,
        reasonCode: i ? 'COUNTERFACTUAL_INPUT_UNAVAILABLE' : null,
      })),
    })
    expect(draft.enabled).toBe(true)
    expect(draft.steps[0]?.lineIds).toBe(nativeId(804))
    expect(draft.steps[1]?.runId).toBe('')
    expect(restoreBillingCounterfactualDraft()).toEqual(emptyBillingCounterfactualDraft())
  })
})
