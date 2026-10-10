import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseCostFromDto,
  enterpriseCostToDto,
} from '@/application/enterprise/mappers/alternative'
import { assertEnterprisePeriod, type EnterprisePeriod } from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  calculateLaborCostReference,
  type LaborCostInput,
} from '@/domain/enterprise/labor-cost-reference'
import {
  convertDecisionCosts,
  type DecisionFxReference,
  type DecisionNativeCost,
} from '@/domain/enterprise/decision-currency-conversion'
import type { evaluateDecisionProviderCost } from './evaluate-decision-provider-cost'
import type { evaluateDecisionElectricityCost } from './evaluate-decision-electricity-cost'

type ProviderDocument = Awaited<ReturnType<typeof evaluateDecisionProviderCost>>
type ElectricityDocument = Awaited<ReturnType<typeof evaluateDecisionElectricityCost>>
export interface DecisionReferenceCostInput {
  readonly period: EnterprisePeriod
  readonly reportingCurrency: string
  readonly asOf: string
  readonly syntheticDependency: boolean
  readonly fxReferences: readonly DecisionFxReference[]
  readonly labor: readonly LaborCostInput[]
  readonly provider: ProviderDocument | null
  readonly electricity: ElectricityDocument | null
}
async function verify(
  document: ProviderDocument | ElectricityDocument,
  format: string,
  engine: string,
  hasher: Hasher,
) {
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(document.inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(document.result))
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({ engineVersion: document.engineVersion, inputManifestHash, resultHash }),
  )
  if (
    document.format !== format ||
    document.version !== 1 ||
    document.engineVersion !== engine ||
    document.inputManifest.engineVersion !== engine ||
    document.inputManifestHash !== inputManifestHash ||
    document.resultHash !== resultHash ||
    document.fingerprint !== fingerprint
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
}
/** 동일 기간의 고정 계산만 연결합니다. 원천의 현재 권한·공식 적용성·저장은 DWI-16 호출자가 확인합니다. */
export async function evaluateDecisionReferenceCosts(
  input: DecisionReferenceCostInput,
  hasher: Hasher,
) {
  const fixed = structuredClone(input)
  assertEnterprisePeriod(fixed.period)
  if (
    typeof fixed.syntheticDependency !== 'boolean' ||
    fixed.labor.length > 1000 ||
    new Set(fixed.labor.map((v) => v.roleId)).size !== fixed.labor.length
  )
    throw new PlatformError('MALFORMED_REQUEST')
  const { provider, electricity } = fixed
  if (provider) {
    await verify(
      provider,
      'ai-cost-dashboard/decision-provider-cost',
      'decision-provider-unit-cost/1',
      hasher,
    )
    if (!sameEnterprisePeriod(fixed.period, provider.inputManifest.period))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  }
  if (electricity) {
    await verify(
      electricity,
      'ai-cost-dashboard/decision-electricity-cost',
      'korean-electricity/1',
      hasher,
    )
    if (
      !sameEnterprisePeriod(fixed.period, electricity.inputManifest.input.period) ||
      !sameEnterprisePeriod(fixed.period, electricity.result.period) ||
      electricity.inputManifest.supplierFingerprint !== (provider?.fingerprint ?? null)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  }
  const lines: DecisionNativeCost[] = [],
    bindings: { id: string; kind: 'provider' | 'electricity' | 'labor'; sourceId: string }[] = []
  for (const [index, line] of (provider?.result.lines ?? []).entries()) {
    const cost = enterpriseCostFromDto(line.cost),
      id = `provider:${index}`
    const currency =
      cost.status === 'calculated'
        ? cost.value.currency
        : cost.status === 'unknown' && cost.knownPartial
          ? cost.knownPartial.currency
          : (line.original?.currency ?? provider!.inputManifest.currency)
    lines.push({ id, currency, cost })
    bindings.push({ id, kind: 'provider', sourceId: provider!.fingerprint })
  }
  if (electricity) {
    lines.push({
      id: 'electricity',
      currency: 'KRW',
      cost: enterpriseCostFromDto(electricity.result.total),
    })
    bindings.push({ id: 'electricity', kind: 'electricity', sourceId: electricity.fingerprint })
  }
  const labor = fixed.labor.map((row, index) => {
    if (!sameEnterprisePeriod(fixed.period, row.period))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const result = calculateLaborCostReference(row),
      id = `labor:${index}`
    lines.push({ id, currency: row.reference.currency, cost: result.cost.base })
    bindings.push({ id, kind: 'labor', sourceId: row.roleId })
    return result
  })
  const converted = convertDecisionCosts({
    reportingCurrency: fixed.reportingCurrency,
    asOf: fixed.asOf,
    period: fixed.period,
    lines,
    references: fixed.fxReferences,
    syntheticDependency:
      fixed.syntheticDependency ||
      labor.some((v) => v.syntheticDependency) ||
      electricity?.result.syntheticDependency === true,
  })
  const range = (value: ReturnType<typeof calculateLaborCostReference>['cost']) => ({
    low: enterpriseCostToDto(value.low),
    base: enterpriseCostToDto(value.base),
    high: enterpriseCostToDto(value.high),
  })
  const conversion = {
    ...converted,
    lines: converted.lines.map((row) => ({
      ...row,
      original: enterpriseCostToDto(row.original),
      converted: enterpriseCostToDto(row.converted),
    })),
    originalTotals: Object.fromEntries(
      Object.entries(converted.originalTotals).map(([currency, cost]) => [
        currency,
        enterpriseCostToDto(cost),
      ]),
    ),
    total: enterpriseCostToDto(converted.total),
  }
  const result = {
    labor: labor.map((row) => ({ ...row, hourly: range(row.hourly), cost: range(row.cost) })),
    conversion,
    bindings,
    syntheticDependency:
      fixed.syntheticDependency ||
      labor.some((v) => v.syntheticDependency) ||
      converted.syntheticDependency ||
      electricity?.result.syntheticDependency === true,
    claims: { fullTca: false as const, cashSavings: false as const, actualSalary: false as const },
  }
  const engineVersion = 'decision-reference-costs/1' as const
  const inputManifest = {
    engineVersion,
    period: fixed.period,
    reportingCurrency: fixed.reportingCurrency,
    asOf: fixed.asOf,
    syntheticDependency: fixed.syntheticDependency,
    labor: fixed.labor,
    fxReferences: fixed.fxReferences,
    providerFingerprint: provider?.fingerprint ?? null,
    electricityFingerprint: electricity?.fingerprint ?? null,
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-reference-costs' as const,
    version: 1 as const,
    engineVersion,
    accessValidation: 'required_at_caller' as const,
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({ engineVersion, inputManifestHash, resultHash }),
    ),
  }
}
