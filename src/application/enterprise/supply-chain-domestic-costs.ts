import { InvalidInputError } from '@/domain/errors/domain-error'
import type {
  EnterpriseEvidenceRef,
  EnterprisePeriod,
  EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import {
  calculateKoreanElectricityCost,
  type KoreanElectricityInput,
} from '@/domain/enterprise/korean-electricity-cost'
import {
  calculateLaborCostReference,
  type LaborCostInput,
} from '@/domain/enterprise/labor-cost-reference'
import {
  convertDecisionCosts,
  type DecisionFxReference,
} from '@/domain/enterprise/decision-currency-conversion'
import {
  assertCapitalPlanRevision,
  type CapitalPlanRevision,
} from '@/domain/enterprise/investment-plan-revisions'
import { capitalPeriodCost } from '@/domain/enterprise/capital-plan'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { assertEnterpriseText } from '@/domain/enterprise/business-service'
import type { SupplyChainAdditionalCost } from '@/domain/enterprise/token-supply-chain-cost'
import { calculatedCost, type CostValue } from '@/domain/value-objects/cost-value'
import { projectPublicGpuProfile } from './project-public-gpu-profile'

interface FixedCostInput<T> {
  readonly id: string
  readonly input: T
  readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
}
export interface SupplyChainDomesticCostInput {
  readonly scope: EnterpriseScope
  readonly period: EnterprisePeriod
  readonly reportingCurrency: string
  readonly asOf: string
  readonly fxReferences: readonly DecisionFxReference[]
  readonly fxEvidenceRefs: readonly EnterpriseEvidenceRef[]
  readonly electricity:
    | (FixedCostInput<KoreanElectricityInput> & {
        readonly costScope: 'energy_only' | 'full_invoice'
      })
    | null
  readonly fixedComponents: readonly (SupplyChainAdditionalCost & {
    readonly currency: string
  })[]
  readonly labor: readonly (FixedCostInput<LaborCostInput> & {
    readonly inclusion: SupplyChainAdditionalCost['inclusion']
  })[]
  readonly gpu:
    | (FixedCostInput<
        Parameters<typeof projectPublicGpuProfile>[0] & {
          readonly period: EnterprisePeriod
          readonly syntheticDependency: boolean
        }
      > & {
        readonly unitPrice: string
        readonly inclusion: SupplyChainAdditionalCost['inclusion']
      })
    | null
  readonly capital:
    | (CapitalPlanRevision & {
        readonly costInclusion: SupplyChainAdditionalCost['inclusion']
      })
    | null
}
export interface SupplyChainDomesticCostResult {
  readonly components: readonly SupplyChainAdditionalCost[]
  /** 선언한 입력의 원통화 참조이며 포함 관계를 대사한 최종 TCA가 아닙니다. */
  readonly originalTotals: Readonly<Record<string, CostValue>>
  readonly initialCash: {
    readonly period: EnterprisePeriod
    readonly originalCost: CostValue
    readonly cost: CostValue
    readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
  } | null
  readonly syntheticDependency: boolean
}

/** 같은 기간의 기존 원가 계산을 연결하며 초기 현금은 별도로 반환합니다. */
export function projectSupplyChainDomesticCosts(
  input: SupplyChainDomesticCostInput,
): SupplyChainDomesticCostResult {
  assertEnterpriseScope(input.scope)
  assertEnterprisePeriod(input.period)
  const native: Array<SupplyChainAdditionalCost & { readonly currency: string }> = []
  let syntheticDependency = false
  const evidence = (refs: readonly EnterpriseEvidenceRef[]) => {
    if (refs.length > 256)
      throw new InvalidInputError('evidenceRefs', '고정 공급 근거는 256개 이하여야 합니다.')
    for (const ref of refs) assertEnterpriseEvidenceRef(ref, input.scope)
    syntheticDependency ||= refs.some((ref) => ref.dataType === 'synthetic_fixture')
  }
  const add = (component: SupplyChainAdditionalCost & { readonly currency: string }) => {
    assertEnterpriseText(component.id, 'component.id', 200)
    assertEnterprisePeriod(component.period)
    if (
      !sameEnterprisePeriod(input.period, component.period) ||
      component.costBasis !== 'period_cost' ||
      !['included', 'additional', 'unknown'].includes(component.inclusion)
    )
      throw new InvalidInputError('component', '같은 기간 원가와 명시한 포함 관계가 필요합니다.')
    evidence(component.evidenceRefs)
    native.push(component)
  }
  evidence(input.fxEvidenceRefs)
  for (const component of input.fixedComponents) add(component)
  if (input.electricity) {
    const { id, input: power, evidenceRefs, costScope } = input.electricity
    if (!['energy_only', 'full_invoice'].includes(costScope))
      throw new InvalidInputError('costScope', '전력량 요금과 전체 요금의 범위를 구분해야 합니다.')
    const calculated = calculateKoreanElectricityCost(power)
    syntheticDependency ||= calculated.syntheticDependency
    add({
      id,
      period: power.period,
      currency: 'KRW',
      costBasis: 'period_cost',
      inclusion:
        power.powerInSupplierPrice === 'included'
          ? 'included'
          : power.powerInSupplierPrice === 'unknown'
            ? 'unknown'
            : 'additional',
      cost: costScope === 'energy_only' ? calculated.energy : calculated.total,
      evidenceRefs,
    })
  }
  for (const row of input.labor) {
    const calculated = calculateLaborCostReference(row.input)
    syntheticDependency ||= calculated.syntheticDependency
    add({
      id: row.id,
      period: row.input.period,
      currency: row.input.reference.currency,
      costBasis: 'period_cost',
      inclusion: row.inclusion,
      cost: calculated.cost.base,
      evidenceRefs: row.evidenceRefs,
    })
  }
  if (input.gpu) {
    const row = input.gpu
    if (!parseEnterpriseDecimal(row.input.instanceCount, 'instanceCount').isInteger())
      throw new InvalidInputError('instanceCount', '물리 인스턴스 수는 정수여야 합니다.')
    const calculated = projectPublicGpuProfile(row.input, row.unitPrice)
    if (
      !calculated.separateElectricityPermitted &&
      input.electricity?.input.powerInSupplierPrice === 'excluded'
    )
      throw new InvalidInputError(
        'powerInSupplierPrice',
        '별도 전력을 청구하지 않는 GPU 가격에 전력 비용을 추가할 수 없습니다.',
      )
    syntheticDependency ||= row.input.syntheticDependency
    add({
      id: row.id,
      period: row.input.period,
      currency: 'USD',
      costBasis: 'period_cost',
      inclusion: row.inclusion,
      cost: calculatedCost(calculated.subtotal),
      evidenceRefs: row.evidenceRefs,
    })
  }
  let initialCash: SupplyChainDomesticCostResult['initialCash'] = null
  if (input.capital) {
    const capital = input.capital
    assertCapitalPlanRevision(capital)
    assertSameEnterpriseScope(input.scope, capital)
    const plan = capital.plan
    syntheticDependency ||= plan.confidence === 'hypothesis'
    const currency =
      plan.kind === 'purchase' ? plan.purchasePrice.currency : plan.monthlyRent.currency
    add({
      id: capital.id,
      period: capital.period,
      currency,
      costBasis: 'period_cost',
      inclusion: capital.costInclusion,
      cost: capitalPeriodCost(plan, capital.recognitionMonths),
      evidenceRefs: plan.evidence,
    })
    if (plan.kind === 'purchase') {
      const originalCost = calculatedCost(capitalCashSchedule(plan, input.period, []).outflow)
      const converted = convertDecisionCosts({
        ...input,
        syntheticDependency,
        lines: [{ id: capital.id + ':purchase', currency, cost: originalCost }],
        references: input.fxReferences,
      })
      initialCash = {
        period: { ...input.period },
        originalCost,
        cost: converted.total,
        evidenceRefs: [...plan.evidence, ...input.fxEvidenceRefs],
      }
    }
  }
  const converted = convertDecisionCosts({
    ...input,
    syntheticDependency,
    lines: native,
    references: input.fxReferences,
  })
  return {
    components: native.map((row, index) => ({
      id: row.id,
      period: { ...row.period },
      costBasis: row.costBasis,
      inclusion: row.inclusion,
      cost: converted.lines[index]!.converted,
      evidenceRefs: [
        ...row.evidenceRefs,
        ...(converted.lines[index]!.fxReferenceId === null ? [] : input.fxEvidenceRefs),
      ],
    })),
    originalTotals: converted.originalTotals,
    initialCash,
    syntheticDependency: converted.syntheticDependency,
  }
}
