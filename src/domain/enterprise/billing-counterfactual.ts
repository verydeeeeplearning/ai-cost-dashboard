import { Decimal } from '../value-objects/decimal'
import type { BillingVarianceFactor } from './billing-scope-comparison'
import type { BillingFixedReference } from './billing-fixed-reference'

/** 입력은 서버에 저장된 실행 ID만 지정한다. 금액이나 결과 문서를 받지 않는다. */
export interface BillingCounterfactualSelection {
  readonly reproducedRunId: string
  readonly steps: readonly {
    readonly factor: BillingVarianceFactor
    readonly runId: string | null
    readonly selectedCostLineRevisionIds?: readonly string[]
  }[]
}
export interface BillingCounterfactualRunPin {
  readonly runId: string
  readonly inputHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly boundary: BillingFixedReference
  readonly ledger: BillingFixedReference
  readonly costLines: readonly BillingFixedReference[]
}
/** v1 mapping은 그대로 복원한다. 이 고정 연결이 있으면 mapping v2를 저장한다. */
export interface BillingCounterfactualBinding {
  readonly format: 'billing-counterfactual/1'
  readonly engineVersion: string
  readonly engineArtifactHash: string
  readonly policyVersion: string
  readonly syntheticDependency: true
  readonly reproduced: BillingCounterfactualRunPin
  readonly steps: readonly {
    readonly factor: BillingVarianceFactor
    readonly run: BillingCounterfactualRunPin | null
    readonly reasonCode: 'COUNTERFACTUAL_INPUT_UNAVAILABLE' | null
  }[]
}

/** 저장된 비용행에서 변환한 의미값이다. 개정 ID와 출처 proof는 별도 manifest로 고정한다. */
export interface BillingCounterfactualLineState {
  readonly key: string
  readonly category: string
  readonly chargeType: string
  readonly fields: Readonly<Record<string, string>>
  readonly quantity: { readonly value: string; readonly unit: string } | null
  readonly hasRate: boolean
}
const stableFields = (
  before: BillingCounterfactualLineState,
  after: BillingCounterfactualLineState,
  allowed: readonly string[],
) =>
  [...new Set([...Object.keys(before.fields), ...Object.keys(after.fields)])].every(
    (field) => allowed.includes(field) || before.fields[field] === after.fields[field],
  )

/** 해당 요인 밖의 입력 변경을 거부한다. 고정 실행이 있다는 사실만으로 원인을 인정하지 않는다. */
export function billingCounterfactualTransitionMatches(
  factor: BillingVarianceFactor,
  previous: readonly BillingCounterfactualLineState[],
  next: readonly BillingCounterfactualLineState[],
): boolean {
  const before = new Map(previous.map((line) => [line.key, line]))
  const after = new Map(next.map((line) => [line.key, line]))
  if (before.size !== previous.length || after.size !== next.length) return false
  const keys = [...new Set([...before.keys(), ...after.keys()])]
  let quantityChanged = false
  for (const key of keys) {
    const a = before.get(key),
      b = after.get(key)
    if (!a || !b) {
      const line = a ?? b!
      if (factor === 'scope') continue
      if (factor === 'tax_credits' && ['tax', 'credit', 'refund'].includes(line.chargeType))
        continue
      return false
    }
    let allowed: readonly string[] = []
    if (factor === 'scope') allowed = ['inclusion', 'includedInLineId']
    if (factor === 'fx') {
      allowed = ['fx', 'fxFacts']
      if (a.fields.unitChargeFormat !== undefined && a.fields.fx !== b.fields.fx)
        allowed = [...allowed, 'originalAmount']
    }
    if (factor === 'tax_credits' && ['tax', 'credit', 'refund'].includes(a.chargeType))
      allowed = ['originalAmount']
    if (factor === 'demand' || factor === 'model_mix' || factor === 'operations') {
      allowed = ['quantity', 'originalAmount']
      if (a.fields.quantity !== b.fields.quantity) {
        quantityChanged = true
        if (
          !a.quantity ||
          !b.quantity ||
          a.quantity.unit !== b.quantity.unit ||
          !a.hasRate ||
          !b.hasRate
        )
          return false
        if (factor === 'model_mix' && (a.category !== 'model_api' || b.category !== 'model_api'))
          return false
        if (factor === 'operations' && a.category !== 'personnel') return false
      } else if (a.fields.originalAmount !== b.fields.originalAmount) return false
    }
    if (factor === 'price') {
      allowed = ['rate', 'originalAmount']
      if (a.fields.originalAmount !== b.fields.originalAmount && (!a.hasRate || !b.hasRate))
        return false
      if (a.fields.rate === b.fields.rate && a.fields.originalAmount !== b.fields.originalAmount)
        return false
    }
    if (!stableFields(a, b, allowed)) return false
  }
  if (factor === 'model_mix' && quantityChanged) {
    const totals = (rows: readonly BillingCounterfactualLineState[]) => {
      const sums = new Map<string, Decimal>()
      for (const row of rows)
        if (row.category === 'model_api') {
          if (!row.quantity) return null
          sums.set(
            row.quantity.unit,
            (sums.get(row.quantity.unit) ?? Decimal.ZERO).plus(Decimal.parse(row.quantity.value)),
          )
        }
      return sums
    }
    const a = totals(previous),
      b = totals(next)
    if (
      !a ||
      !b ||
      a.size !== b.size ||
      [...a].some(([unit, value]) => value.toString() !== b.get(unit)?.toString())
    )
      return false
  }
  return true
}
