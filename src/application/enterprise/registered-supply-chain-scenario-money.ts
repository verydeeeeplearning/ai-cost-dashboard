import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { createDecisionFactObservation } from '@/domain/enterprise/decision-fact-observation'
import {
  evaluateSupplyChainObservationCosts,
  type SupplyChainAdditionalCost,
} from '@/domain/enterprise/token-supply-chain-cost'
import type { SupplyChainScenarioCapacity } from '@/domain/enterprise/supply-chain-capacity'
import { evaluateSupplyChainContractCash } from '@/domain/enterprise/supply-chain-contract-cash'
import type { FixedTransitionContract } from '@/domain/enterprise/contract-transition-timeline'
import { evaluateResourceAllocation } from '@/domain/enterprise/resource-allocation-revision'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { providerPriceSubtotal } from '@/domain/providers/provider-offering'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type {
  PublicEconomicCalculationInput,
  PublicEconomicReferenceRequest,
} from './ports/public-economic-references'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type {
  RegisteredScenarioCosts,
  RegisteredScenarioCashComparison,
  RegisteredScenarioRevisionRef,
  RegisteredSupplyChainScenario,
} from './registered-supply-chain-scenario-contract'
import {
  projectSupplyChainDomesticCosts,
  type SupplyChainDomesticCostInput,
} from './supply-chain-domestic-costs'
import { enterpriseRevisionHash } from './revision-hash'
import { requireEvidenceReferenceAccess, evidenceTargets } from './evidence-reference-access'
import { decisionFactDataReferences } from './decision-fact-access'
import type { DecisionFactKind } from '@/domain/enterprise/decision-fact'
import { enterpriseEvidenceDataReference } from './evidence-access'

type Purpose = 'read' | 'process' | 'internal_report'
async function publicMetadata(
  context: RequestContext,
  tx: EnterpriseReadPorts,
  ref: PublicEconomicReferenceRequest,
  purpose: Purpose,
) {
  if (!tx.publicEconomicInputs) return null
  const metadata = await tx.publicEconomicInputs.readFixed(ref)
  if (!metadata) return null
  if (
    metadata.kind !== ref.kind ||
    metadata.revisionId !== ref.revisionId ||
    metadata.itemId !== ref.itemId ||
    metadata.normalizedHash !== ref.expectedNormalizedHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (!metadata.sourceRevisionId) return null
  const scope = { scope: 'public' as const }
  const control = await tx.evidence.getSourceControl(scope, metadata.sourceRevisionId)
  if (!control || !control.currentRightsRevisionId) return null
  if (control.state === 'withdrawn' || control.state === 'access_restricted')
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  if (purpose === 'process' && control.state !== 'available') return null
  const rights = await tx.evidence.getRightsRevision(scope, control.currentRightsRevisionId)
  if (!rights) return null
  if (
    rights.sourceRevisionId !== metadata.sourceRevisionId ||
    rights.sourceKind !== metadata.sourceKind
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const uses =
    purpose === 'process'
      ? (['read', 'process', 'internal_report'] as const)
      : purpose === 'internal_report'
        ? (['read', 'internal_report'] as const)
        : (['read'] as const)
  const decisions = uses.map((use) =>
    decideEnterpriseSourceUse(rights, use, context.now.toISOString()),
  )
  if (decisions.some((value) => !value.allowed && value.reason !== 'unconfirmed'))
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  if (decisions.some((value) => !value.allowed)) return null
  await tx.evidence.requireCurrentRights(
    scope,
    metadata.sourceRevisionId,
    uses,
    context.now.toISOString(),
  )
  return metadata
}
async function publicInput(
  context: RequestContext,
  tx: EnterpriseReadPorts,
  ref: PublicEconomicReferenceRequest,
  purpose: Purpose,
) {
  const metadata = await publicMetadata(context, tx, ref, purpose)
  if (!metadata || !tx.publicEconomicInputs) return null
  const value = await tx.publicEconomicInputs.readInput(ref)
  if (!value) return null
  if (
    value.kind !== ref.kind ||
    value.fixed.normalizedHash !== metadata.normalizedHash ||
    value.fixed.revisionId !== ref.revisionId ||
    value.fixed.itemId !== ref.itemId
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return { value, metadata }
}
async function fixedRevision<T extends EnterpriseRevision>(
  value: T | null,
  ref: RegisteredScenarioRevisionRef,
  hasher: Hasher,
): Promise<T | null> {
  if (!value) return null
  if (
    value.id !== ref.revisionId ||
    value.payloadHash !== ref.payloadHash ||
    (await enterpriseRevisionHash(value, hasher)) !== value.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
async function internalAccess(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  purpose: Purpose,
  dataKind: 'commercial_contract' | 'price_contract' | 'organization_reference',
) {
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: decision.organizationId,
    action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
    references: [{ kind: 'organization', organizationId: decision.organizationId, dataKind }],
  })
}

async function readRegisteredContract(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  ref: RegisteredScenarioCashComparison['keep'][number],
  purpose: Purpose,
  hasher: Hasher,
) {
  await internalAccess(context, decision, tx, purpose, 'commercial_contract')
  const scope = { organizationId: decision.organizationId, dataMode: decision.dataMode }
  const contract = await fixedRevision(
    await tx.commercialContracts.getRevision(scope, ref.revisionId),
    ref,
    hasher,
  )
  if (!contract) return null
  assertSameEnterpriseScope(decision, contract)
  if (contract.currency !== decision.currency) throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const recognition = ref.recognition
    ? await fixedRevision(
        (await tx.contractRecognitionPolicies?.getRevision(scope, ref.recognition.revisionId)) ??
          null,
        ref.recognition,
        hasher,
      )
    : null
  const evidence = [
    ...contract.evidence,
    ...contract.paymentEvents.flatMap((event) => event.evidence),
  ]
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: decision.organizationId,
    action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
    references: evidence.map((ref) => enterpriseEvidenceDataReference(ref, ref.dataType)),
  })
  await requireEvidenceReferenceAccess(
    tx,
    context,
    decision,
    evidence,
    [
      ...evidenceTargets(decision.targets),
      { type: 'commercial_contract', entityId: contract.entityId, revisionId: contract.id },
    ],
    purpose,
  )
  return { contract, recognition }
}
async function readRegisteredCapital(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  ref: RegisteredScenarioRevisionRef,
  purpose: Purpose,
  hasher: Hasher,
) {
  await internalAccess(context, decision, tx, purpose, 'organization_reference')
  const value = await fixedRevision(
    await tx.investmentPlans.getCapitalRevision(decision, ref.revisionId),
    ref,
    hasher,
  )
  if (!value) return null
  assertSameEnterpriseScope(decision, value)
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: decision.organizationId,
    action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
    references: value.plan.evidence.map((ref) =>
      enterpriseEvidenceDataReference(ref, ref.dataType),
    ),
  })
  await requireEvidenceReferenceAccess(
    tx,
    context,
    decision,
    value.plan.evidence,
    evidenceTargets(decision.targets),
    purpose,
  )
  return value
}
async function readRegisteredAllocation(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  ref: RegisteredScenarioRevisionRef,
  purpose: Purpose,
  hasher: Hasher,
): Promise<
  | { readonly missing: 'allocation_revision' | 'pool_revision' }
  | { readonly allocation: ResourceAllocationRevision; readonly pool: ResourcePoolRevision }
> {
  await internalAccess(context, decision, tx, purpose, 'organization_reference')
  const allocation = await fixedRevision(
    await tx.allocations.getAllocationRevision(decision, ref.revisionId),
    ref,
    hasher,
  )
  if (!allocation) return { missing: 'allocation_revision' as const }
  const pool = await tx.resources.getRevision(decision, allocation.poolRevisionId)
  if (!pool) return { missing: 'pool_revision' as const }
  assertSameEnterpriseScope(decision, allocation)
  assertSameEnterpriseScope(decision, pool)
  if (!sameEnterprisePeriod(pool.period, decision.period) || pool.currency !== decision.currency)
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  if ((await enterpriseRevisionHash(pool, hasher)) !== pool.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const kinds = pool.costLines.flatMap((line): DecisionFactKind[] =>
    line.provenance.sourceKind === 'organization_invoice'
      ? ['billing']
      : line.provenance.sourceKind === 'commercial_contract'
        ? ['contract']
        : ['telemetry', 'labor_record'].includes(line.provenance.sourceKind)
          ? ['labor']
          : [],
  )
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: decision.organizationId,
    action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
    references: decisionFactDataReferences(decision, kinds),
  })
  return { allocation, pool }
}

/** 검증한 선언의 원천 권리만 확인하며 고정 원가·현금은 재계산하지 않습니다. */
export async function requireRegisteredScenarioMoneyReportAccess(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  declaration: Pick<RegisteredSupplyChainScenario, 'costs' | 'cashComparison'>,
  hasher: Hasher,
) {
  const costs = declaration.costs
  if (costs) {
    const refs = [
      ...costs.fxRefs,
      ...(costs.gpu ? [costs.gpu.priceRef] : []),
      ...(costs.electricity?.tariffRefs ?? []),
      ...costs.labor.map((item) => item.reference),
    ]
    for (const ref of new Map(refs.map((ref) => [JSON.stringify(ref), ref])).values())
      if (!(await publicMetadata(context, tx, ref, 'internal_report')))
        throw new PlatformError('VALIDATION_REQUIRED')
    if (
      costs.capital &&
      !(await readRegisteredCapital(
        context,
        decision,
        tx,
        costs.capital,
        'internal_report',
        hasher,
      ))
    )
      throw new PlatformError('EVIDENCE_UNAVAILABLE')
  }
  const cash = declaration.cashComparison
  if (cash) {
    for (const ref of [...cash.keep, ...cash.change])
      if (!(await readRegisteredContract(context, decision, tx, ref, 'internal_report', hasher)))
        throw new PlatformError('EVIDENCE_UNAVAILABLE')
    for (const ref of [cash.capital?.keep, cash.capital?.change])
      if (
        ref &&
        !(await readRegisteredCapital(context, decision, tx, ref, 'internal_report', hasher))
      )
        throw new PlatformError('EVIDENCE_UNAVAILABLE')
    for (const ref of [cash.allocations?.keep, cash.allocations?.change]) {
      if (!ref) continue
      const fixed = await readRegisteredAllocation(
        context,
        decision,
        tx,
        ref,
        'internal_report',
        hasher,
      )
      if ('missing' in fixed) throw new PlatformError('EVIDENCE_UNAVAILABLE')
    }
  }
}

/** 선택한 공개 고정 ID만 읽고, 기간 원가와 초기 현금을 합산하지 않습니다. */
export async function projectRegisteredScenarioCosts(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  scenario: SupplyChainScenarioCapacity,
  declared: RegisteredScenarioCosts,
  purpose: Purpose,
  hasher: Hasher,
) {
  const period = decision.period,
    sourceRef = scenario.sourceRef,
    components: SupplyChainAdditionalCost[] = []
  const scope = { organizationId: decision.organizationId, dataMode: decision.dataMode }
  const fxReferences: SupplyChainDomesticCostInput['fxReferences'][number][] = []
  const fixedComponents: SupplyChainDomesticCostInput['fixedComponents'][number][] = []
  const labor: SupplyChainDomesticCostInput['labor'][number][] = []
  const missing = (id: string, inclusion: SupplyChainAdditionalCost['inclusion'] = 'additional') =>
    components.push({
      id,
      period,
      costBasis: 'period_cost',
      inclusion,
      cost: unknownCost('REGISTERED_COST_INPUT_UNAVAILABLE', [id]),
      evidenceRefs: [sourceRef],
    })
  for (const ref of declared.fxRefs) {
    if (ref.kind !== 'exchange_rate') throw new PlatformError('INTEGRITY_VIOLATION')
    const resolved = await publicInput(context, tx, ref, purpose)
    if (resolved?.value.kind === 'exchange_rate') fxReferences.push(resolved.value.reference)
  }
  let gpu: SupplyChainDomesticCostInput['gpu'] = null
  if (declared.gpu) {
    const item = declared.gpu
    if (item.priceRef.kind !== 'gpu_price') throw new PlatformError('INTEGRITY_VIOLATION')
    const resolved = await publicInput(context, tx, item.priceRef, purpose)
    const sizing = scenario.evaluation.alternatives[0]?.sizing
    if (
      !resolved ||
      resolved.value.kind !== 'gpu_price' ||
      sizing?.status !== 'calculated' ||
      sizing.provisionedPhysicalChips === null ||
      sizing.billableHours === null
    )
      missing('gpu', item.inclusion)
    else {
      const price = resolved.value.price,
        count = Decimal.parse(sizing.provisionedPhysicalChips),
        hours = Decimal.parse(sizing.billableHours)
      const bundle = resolved.value.sourceConfiguration.gpusPerUnit
      if (
        price.scope.kind !== 'public' ||
        price.dimension !== 'gpu_hour' ||
        price.conditions.billingPeriod !== 'hour' ||
        bundle !== item.gpusPerInstance ||
        !Number.isSafeInteger(bundle) ||
        bundle < 1
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const unitRate = Decimal.parse(price.rate)
        .dividedBy(Decimal.parse(price.unitQuantity))
        .toString()
      const excluded = resolved.metadata.missingScope.filter(
        (field) => field !== 'source_reuse_permissions_unconfirmed',
      )
      if (
        price.conditions.commitmentMonths !== undefined ||
        price.conditions.upfrontAmount !== undefined
      )
        missing('gpu_commitment_payment_schedule')
      if (excluded.length)
        components.push({
          id: 'gpu_scope',
          period,
          costBasis: 'period_cost',
          inclusion: 'additional',
          cost: unknownCost('PUBLIC_GPU_COST_SCOPE_PARTIAL', excluded),
          evidenceRefs: [sourceRef],
        })
      if (price.conditions.gpusPerUnit !== undefined) {
        if (price.conditions.gpusPerUnit !== bundle) throw new PlatformError('INTEGRITY_VIOLATION')
        const instances = count.dividedBy(Decimal.fromInteger(bundle))
        if (!instances.isInteger()) throw new PlatformError('INTEGRITY_VIOLATION')
        if (instances.isZero())
          fixedComponents.push({
            id: 'gpu',
            period,
            costBasis: 'period_cost',
            currency: price.currency,
            inclusion: item.inclusion,
            cost: calculatedCost(Money.zero(price.currency)),
            evidenceRefs: [sourceRef],
          })
        else if (
          price.currency === 'USD' &&
          resolved.metadata.conditions.electricityPricing === 'not_separately_priced'
        )
          gpu = {
            id: 'gpu',
            input: {
              instanceCount: instances.toString(),
              billedHoursPerInstance: hours.toString(),
              gpusPerInstance: bundle,
              billingUnit: 'instance_hour',
              electricityPricing: 'not_separately_priced',
              period,
              syntheticDependency: decision.dataMode === 'demo',
            },
            unitPrice: unitRate,
            inclusion: item.inclusion,
            evidenceRefs: [sourceRef],
          }
        else missing('gpu_billing_terms', item.inclusion)
      } else {
        // 1 GPU당 공개 단가에는 구성 GPU 수를 다시 곱하지 않습니다.
        fixedComponents.push({
          id: 'gpu',
          period,
          costBasis: 'period_cost',
          currency: price.currency,
          inclusion: item.inclusion,
          cost: calculatedCost(
            Money.of(
              Decimal.parse(providerPriceSubtotal(unitRate, count.times(hours).toString())),
              price.currency,
            ),
          ),
          evidenceRefs: [sourceRef],
        })
      }
    }
  }
  let electricity: SupplyChainDomesticCostInput['electricity'] = null
  if (declared.electricity) {
    const item = declared.electricity
    const tariffs: Extract<
      PublicEconomicCalculationInput,
      { kind: 'korean_electricity' }
    >['tariff'][] = []
    for (const ref of item.tariffRefs) {
      if (ref.kind !== 'korean_electricity') throw new PlatformError('INTEGRITY_VIOLATION')
      const resolved = await publicInput(context, tx, ref, purpose)
      if (resolved?.value.kind === 'korean_electricity') tariffs.push(resolved.value.tariff)
    }
    if (!tariffs.length || period.timeZone !== 'Asia/Seoul')
      missing('electricity', item.powerInSupplierPrice === 'included' ? 'included' : 'additional')
    else
      electricity = {
        id: 'electricity',
        costScope: item.costScope,
        evidenceRefs: [sourceRef],
        input: {
          period,
          powerInSupplierPrice: item.powerInSupplierPrice,
          supply: 'kepco_reference',
          syntheticDependency: decision.dataMode === 'demo',
          profile: { ...tariffs[0]!.profile, applicability: 'assumed' },
          calendar: {
            id: scenario.scenarioId,
            contentHash: scenario.sourceHash,
            period,
            holidays: item.holidays,
          },
          tariffs,
          energy: [
            {
              id: 'registered-energy',
              period,
              sourceRef: scenario.scenarioId,
              boundary: item.boundary,
              pue: item.pue,
              reading: { kind: 'kwh', value: item.kwh, basis: 'estimated' },
              distribution: 'uniform_assumption',
            },
          ],
          basicCharges: [],
          invoicePolicy: null,
        },
      }
  }
  for (const item of declared.labor) {
    if (item.reference.kind !== 'labor_statistics') throw new PlatformError('INTEGRITY_VIOLATION')
    const resolved = await publicInput(context, tx, item.reference, purpose)
    if (!resolved || resolved.value.kind !== 'labor_statistics') {
      missing('labor:' + item.roleId, item.inclusion)
      continue
    }
    const reference = resolved.value.reference
    labor.push({
      id: 'labor:' + item.roleId,
      inclusion: item.inclusion,
      evidenceRefs: [sourceRef],
      input: {
        roleId: item.roleId,
        period,
        minutes: item.minutes,
        timeBasis: item.timeBasis,
        population: reference.population,
        syntheticDependency: decision.dataMode === 'demo',
        reference,
        selectionPolicy: {
          id: scenario.scenarioId,
          contentHash: scenario.sourceHash,
          sourceRef: scenario.scenarioId,
          reason: item.selectionReason,
        },
        burdenPolicy: null,
        timeConversion: null,
      },
    })
  }
  for (const fee of declared.fixedFees)
    fixedComponents.push({
      id: fee.id,
      period,
      costBasis: 'period_cost',
      currency: fee.currency,
      inclusion: fee.inclusion,
      cost: calculatedCost(Money.of(Decimal.parse(fee.amount), fee.currency)),
      evidenceRefs: [sourceRef],
    })
  let capital: SupplyChainDomesticCostInput['capital'] = null
  if (declared.capital) {
    const value = await readRegisteredCapital(
      context,
      decision,
      tx,
      declared.capital,
      purpose,
      hasher,
    )
    if (!value) missing('capital', declared.capital.inclusion)
    else {
      assertSameEnterpriseScope(decision, value)
      if (!sameEnterprisePeriod(value.period, period))
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      capital = { ...value, costInclusion: declared.capital.inclusion }
    }
  }
  const domestic = projectSupplyChainDomesticCosts({
    scope,
    period,
    reportingCurrency: decision.currency,
    asOf: declared.asOf,
    fxReferences,
    fxEvidenceRefs: [sourceRef],
    electricity,
    fixedComponents,
    labor,
    gpu,
    capital,
  })
  components.push(...domestic.components)
  if (!components.length) missing('provided_cost_components')
  const basis = scenario.evaluation.inputManifest.basis
  return evaluateSupplyChainObservationCosts({
    observation: createDecisionFactObservation({
      context: {
        ...scope,
        period: basis.period,
        serviceKey: basis.serviceKey,
        populationId: basis.populationId,
        cohortId: basis.cohortId,
        configurationKey: basis.configurationKey,
        definitionKey: basis.definitionKey,
        unit: basis.unit,
      },
      records: [],
      selectedAttempts: [],
      tokenSemantics: [],
    }),
    currency: decision.currency,
    costBasis: 'period_cost',
    adjustmentPolicy: 'unknown',
    eventRelations: [],
    additionalComponents: components,
    missingComponents: [],
  })
}

/** 전체 계약 목록을 가져오지 않고 명시한 keep/change 고정 개정만 재사용합니다. */
export async function projectRegisteredScenarioCash(
  context: RequestContext,
  decision: DecisionCaseRevision,
  tx: EnterpriseReadPorts,
  declared: RegisteredScenarioCashComparison,
  purpose: Purpose,
  hasher: Hasher,
) {
  await internalAccess(context, decision, tx, purpose, 'commercial_contract')
  const packet = async (
    ref: RegisteredScenarioCashComparison['keep'][number],
  ): Promise<FixedTransitionContract | null> => {
    return readRegisteredContract(context, decision, tx, ref, purpose, hasher)
  }
  const keep = await Promise.all(declared.keep.map(packet)),
    change = await Promise.all(declared.change.map(packet))
  const unavailable = () =>
    unknownCost('REGISTERED_CASH_INPUT_UNAVAILABLE', ['fixed_contract_comparison'])
  if (
    !keep.length ||
    !change.length ||
    keep.some((value) => value === null) ||
    change.some((value) => value === null)
  )
    return {
      futureCash: {
        keep: unavailable(),
        change: unavailable(),
        incrementalOutflow: unavailable(),
        cashSavings: unavailable(),
      },
      paymentSubsets: {
        initial: unavailable(),
        transition: unavailable(),
        dual_operation: unavailable(),
      },
      allocatedPeriodCostChange: unavailable(),
      syntheticDependency: decision.dataMode === 'demo',
    }
  const readCapital = async (ref: RegisteredScenarioRevisionRef | null) => {
    if (!ref) return null
    return readRegisteredCapital(context, decision, tx, ref, purpose, hasher)
  }
  const readAllocation = async (ref: RegisteredScenarioRevisionRef | null): Promise<CostValue> => {
    if (!ref) return unknownCost('ALLOCATION_NOT_REGISTERED', ['allocation_revision'])
    const fixed = await readRegisteredAllocation(context, decision, tx, ref, purpose, hasher)
    if ('missing' in fixed) return unknownCost('ALLOCATION_NOT_REGISTERED', [fixed.missing])
    const { allocation, pool } = fixed
    // 자원 개정의 원가 배부입니다. 존재하지 않는 evidence 필드를 만들거나 지급 사실로 승격하지 않습니다.
    const result = evaluateResourceAllocation(allocation, pool)
    const target = decision.targets.find((value) => value.type === 'service')
    if (!target || target.type !== 'service') throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const value = result.allocations.find(
      (value) => value.id === target.serviceRevisionId.toLowerCase(),
    )
    return value
      ? calculatedCost(value.amount)
      : unknownCost('ALLOCATION_NOT_REGISTERED', ['service_recipient'])
  }
  const capital = declared.capital
    ? {
        keep: await readCapital(declared.capital.keep),
        change: await readCapital(declared.capital.change),
      }
    : null
  const result = evaluateSupplyChainContractCash({
    timeline: {
      organizationId: decision.organizationId,
      dataMode: decision.dataMode,
      period: decision.period,
      currency: decision.currency,
      asOf: declared.asOf,
      keep: keep.filter((value): value is FixedTransitionContract => value !== null),
      change: change.filter((value): value is FixedTransitionContract => value !== null),
    },
    prepayments: [],
    capital,
    allocatedPeriodCost: declared.allocations
      ? {
          keep: await readAllocation(declared.allocations.keep),
          change: await readAllocation(declared.allocations.change),
        }
      : null,
    paymentSubsets: declared.paymentSubsets,
  })
  const keepMissing = !!(declared.capital?.keep && !capital?.keep),
    changeMissing = !!(declared.capital?.change && !capital?.change)
  const partial = (value: CostValue) =>
    unknownCost(
      'REGISTERED_CAPITAL_CASH_UNAVAILABLE',
      ['capital_revision'],
      value.status === 'calculated'
        ? value.value
        : value.status === 'unknown'
          ? value.knownPartial
          : undefined,
    )
  return {
    futureCash:
      keepMissing || changeMissing
        ? {
            keep: keepMissing ? partial(result.futureCash.keep) : result.futureCash.keep,
            change: changeMissing ? partial(result.futureCash.change) : result.futureCash.change,
            incrementalOutflow: unknownCost('REGISTERED_CAPITAL_CASH_UNAVAILABLE', [
              'capital_revision',
            ]),
            cashSavings: unknownCost('REGISTERED_CAPITAL_CASH_UNAVAILABLE', ['capital_revision']),
          }
        : result.futureCash,
    paymentSubsets: result.paymentSubsets,
    allocatedPeriodCostChange: result.allocatedPeriodCostChange,
    syntheticDependency: result.syntheticDependency,
  }
}
