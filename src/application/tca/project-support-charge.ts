import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { calculateSupportCharge } from '@/domain/tca/support-charge'
import {
  assertSupportChargePolicyRevision,
  supportChargeSourceId,
  SUPPORT_CHARGE_SOURCE_PREFIX,
  type SupportChargeCalculation,
  type SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'

/** 현재 권한·같은 transaction의 고정 참조는 호출자가 확인한다. 입력 모수를 기간 인식한 뒤 새 행을 만든다. */
export async function projectSupportCharge(
  input: {
    readonly boundary: CostBoundaryRevision
    readonly ledger: CostLedgerRevision
    readonly policy: SupportChargePolicyRevision
    readonly baseLineRevisionIds: readonly string[]
    readonly dependencies: readonly SupportChargeCalculation[]
    readonly metadata: {
      readonly calculationId: string
      readonly lineId: string
      readonly entityId: string
      readonly economicEventId: string
      readonly createdBy: string
      readonly createdAt: string
      readonly cashDate: string | null
    }
  },
  hasher: Hasher,
): Promise<{ readonly line: CostLineRevision; readonly calculation: SupportChargeCalculation }> {
  const { boundary, ledger, policy, metadata } = input
  assertSupportChargePolicyRevision(policy)
  assertSameEnterpriseScope(boundary, ledger)
  assertSameEnterpriseScope(boundary, policy)
  if (
    policy.boundaryRevisionId !== boundary.id ||
    policy.policy.currency !== boundary.reportingCurrency
  )
    throw new PlatformError('VALIDATION_FAILED')
  for (const value of [boundary, ledger, policy, ...ledger.lines])
    if ((await enterpriseRevisionHash(value, hasher)) !== value.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
  const evaluated = evaluateCostLedger(boundary, ledger)
  const fixedDependencies = new Map(
    input.dependencies.map((calculation) => [calculation.id, calculation]),
  )
  if (fixedDependencies.size !== input.dependencies.length)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const used = new Set<string>()
  const rows = ledger.lines.map((line, index) => {
    const dependencyId = supportChargeSourceId(line.tags)
    const dependency = dependencyId === null ? null : fixedDependencies.get(dependencyId)
    if (dependencyId !== null && !dependency) throw new PlatformError('INTEGRITY_VIOLATION')
    if (dependency) {
      assertSameEnterpriseScope(boundary, dependency)
      if (
        dependency.outputLine.id !== line.id ||
        dependency.outputLine.hash !== line.payloadHash ||
        dependency.boundary.id !== boundary.id ||
        dependency.boundary.hash !== boundary.payloadHash ||
        dependency.formulaVersion !== 'support-charge/1' ||
        dependency.result.formulaVersion !== dependency.formulaVersion ||
        canonicalJson(dependency.result.cost) !== canonicalJson(line.originalAmount)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      used.add(dependency.id)
    }
    return {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      lineId: line.id,
      period: boundary.period,
      currency: boundary.reportingCurrency,
      unit: 'money' as const,
      cost: evaluated.rows[index]!.cost,
      dependsOnLineIds: dependency?.baseLines.map((ref) => ref.id) ?? [],
    }
  })
  if (used.size !== fixedDependencies.size) throw new PlatformError('INTEGRITY_VIOLATION')
  for (const dependency of input.dependencies)
    if ((await enterpriseRevisionHash(dependency, hasher)) !== dependency.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
  const result = calculateSupportCharge({
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    supportLineId: metadata.lineId,
    currency: boundary.reportingCurrency,
    period: boundary.period,
    baseLineIds: input.baseLineRevisionIds,
    lines: rows,
    policy: policy.policy,
  })
  const amount =
    result.cost.status === 'calculated'
      ? result.cost.value
      : result.cost.status === 'unknown'
        ? result.cost.knownPartial
        : undefined
  if (amount && amount.amount.toString().length > 40)
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  const candidate: CostLineRevision = {
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    id: metadata.lineId,
    entityId: metadata.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: metadata.createdBy,
    createdAt: metadata.createdAt,
    boundaryRevisionId: boundary.id,
    economicEventId: metadata.economicEventId,
    sourceLineKey: 'support:' + metadata.calculationId,
    categoryId: 'maintenance_support',
    legacyComponent: 'maintenance',
    tags: [SUPPORT_CHARGE_SOURCE_PREFIX + metadata.calculationId],
    origin: 'manual_assumption',
    provenance: {
      sourceKind: 'user_assumption',
      syntheticDependency:
        boundary.dataMode === 'demo' ||
        policy.policy.rateBasis === 'declared_assumption' ||
        ledger.lines.some((line) => line.provenance.syntheticDependency),
    },
    evidenceLevel: 'assumed',
    chargeType: 'charge',
    originalAmount: result.cost,
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: boundary.period,
    cashDate: metadata.cashDate,
    recognitionPolicy: 'as_reported',
    recurrence: 'recurring',
    inclusion: 'separate',
    includedInLineId: null,
    scope: { kind: 'unallocated' },
    ownerRole: '지원료 정책 확인 담당',
    taxRecoverable: null,
    evidence: policy.evidence,
    assumptions: [
      '고정 지원료 정책과 같은 기간의 비용 모수로 산정한 비용이며 실현 효과가 아닙니다.',
      ...policy.assumptions,
    ],
  }
  const line = { ...candidate, payloadHash: await enterpriseRevisionHash(candidate, hasher) }
  const baseRefs = result.includedBaseLineIds.map((id) => {
    const source = ledger.lines.find((line) => line.id.toLowerCase() === id)
    if (!source) throw new PlatformError('NOT_FOUND')
    return { id: source.id, hash: source.payloadHash }
  })
  const value: SupportChargeCalculation = {
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    id: metadata.calculationId,
    entityId: metadata.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: metadata.createdAt,
    createdBy: metadata.createdBy,
    formulaVersion: 'support-charge/1',
    boundary: { id: boundary.id, hash: boundary.payloadHash },
    sourceLedger: { id: ledger.id, hash: ledger.payloadHash },
    policy: { id: policy.id, hash: policy.payloadHash },
    outputLine: { id: line.id, hash: line.payloadHash },
    baseLines: baseRefs,
    dependencyCalculations: input.dependencies.map((value) => ({
      id: value.id,
      hash: value.payloadHash,
    })),
    result,
  }
  const calculation = { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
  return { line, calculation }
}
