import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { BILLING_VARIANCE_ORDER } from '@/domain/enterprise/billing-scope-comparison'
import { billingMappingFieldsSchema } from '@/infrastructure/persistence/billing-scope-mapping-schema'

const fields = () => ({
  dataMode: 'demo',
  serviceId: randomUUID(),
  serviceRevisionId: randomUUID(),
  planLedgerRevisionId: randomUUID(),
  boundaryRevisionId: randomUUID(),
  definitionRevisionId: randomUUID(),
  selectedCostLineRevisionIds: [randomUUID()],
  admissionIds: [randomUUID()],
  components: ['charge'],
  rowRules: [{ sourceRecordId: 'synthetic-1', economicEventId: 'fixed-1' }],
  outcomeDatasetRevisionId: null,
  valueRevisionIds: [],
  economicEvaluationRevisionId: null,
})
const counterfactual = () => ({
  reproducedRunId: randomUUID(),
  steps: BILLING_VARIANCE_ORDER.map((factor) => ({ factor, runId: randomUUID() as string | null })),
})
describe('청구 고정 반사실 입력 계약', () => {
  it('7개 고정 단계의 서버 실행 ID만 허용하고 비용을 caller가 전달하지 않는다', () => {
    expect(
      billingMappingFieldsSchema.safeParse({ ...fields(), counterfactual: counterfactual() })
        .success,
    ).toBe(true)
  })
  it('요인 순서·중복·금액/결과를 임의로 전달한 입력을 거부한다', () => {
    const input = counterfactual()
    expect(
      billingMappingFieldsSchema.safeParse({
        ...fields(),
        counterfactual: { ...input, steps: [...input.steps].reverse() },
      }).success,
    ).toBe(false)
    expect(
      billingMappingFieldsSchema.safeParse({
        ...fields(),
        counterfactual: { ...input, reproducedAmount: '25000000' },
      }).success,
    ).toBe(false)
  })
  it('자료 미확인 이후의 단계도 null로 명시하고 구형 입력의 bytes 의미를 보존한다', () => {
    const input = counterfactual()
    input.steps = input.steps.map((step, i) => ({ ...step, runId: i < 3 ? step.runId : null }))
    expect(
      billingMappingFieldsSchema.safeParse({ ...fields(), counterfactual: input }).success,
    ).toBe(true)
    const old = fields()
    expect(billingMappingFieldsSchema.parse(old)).toEqual(old)
    expect('counterfactual' in billingMappingFieldsSchema.parse(old)).toBe(false)
  })
})
