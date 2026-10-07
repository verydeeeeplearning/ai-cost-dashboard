import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type {
  EnterpriseScope,
  EnterprisePeriod,
  EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'
import type { EnterpriseRevisionRef } from '@/domain/enterprise/revision'
import type { DiscountPolicy } from '@/domain/enterprise/discount-factor'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { organizationCostAfterRemoval } from '@/domain/enterprise/resource-pool'
import {
  compareContractCashSchedules,
  remainingContractObligations,
  type CashEvent,
} from '@/domain/enterprise/contract-cash-schedule'
import {
  evaluateInvestmentCashFlow,
  type InvestmentCashFlow,
} from '@/domain/enterprise/investment-cash-flow'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import type { EnterpriseUnitOfWork, EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import { EnterpriseInvestments } from './investments'
import { EnterpriseInvestmentPlans } from './investment-plans'
import { investmentToJson } from '../dtos/investment-json'
const required = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
export interface FixedCashSource {
  readonly kind: 'contract' | 'capital'
  readonly revision: EnterpriseRevisionRef
  readonly scenario: 'baseline' | 'change'
  readonly periodIndices: Readonly<Record<string, number>>
}
/** Preview는 저장된 사건의 고정 개정만 읽는다. 가정 제거 가능성·할인율은 명시 입력이며 승인하지 않는다. */
export class EnterpriseInvestmentComparisons {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseUnitOfWork
      hasher: Hasher
      investments: EnterpriseInvestments
      plans: EnterpriseInvestmentPlans
    },
  ) {}
  private async document(kind: string, input: unknown, result: unknown) {
    const manifest = investmentToJson(input),
      output = investmentToJson(result)
    const inputHash = await this.deps.hasher.sha256Hex(canonicalJson(manifest)),
      resultHash = await this.deps.hasher.sha256Hex(canonicalJson(output))
    return {
      format: `ai-cost-dashboard/${kind}`,
      version: 1,
      engineVersion: 'enterprise-investment-preview-1.0.0',
      inputManifest: manifest,
      inputHash,
      result: output,
      resultHash,
      fingerprint: await this.deps.hasher.sha256Hex(canonicalJson({ kind, inputHash, resultHash })),
      persisted: false,
      authorizationCreated: false,
    }
  }
  async resourceChange(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      currency: string
      period: EnterprisePeriod
      basis: EnterpriseRecognitionBasis
      allocationChanges?: readonly { beforeRevisionId: string; afterRevisionId: string }[]
      sources: readonly {
        resourceId: string
        resourceRevisionId: string
        costLineId: string
        kind: 'direct' | 'shared'
        removed: boolean
        removable: boolean | null
      }[]
    },
  ) {
    const direct: Parameters<typeof organizationCostAfterRemoval>[2][number][] = [],
      shared: Parameters<typeof organizationCostAfterRemoval>[3][number][] = []
    const hashes = []
    for (const source of input.sources) {
      const value = await this.deps.investments.read(
        context,
        { scope: input.scope, entityId: source.resourceId, revisionId: source.resourceRevisionId },
        'resource',
      )
      if (!('costLines' in value.revision)) throw new PlatformError('INTEGRITY_VIOLATION')
      const line = required(
        value.revision.costLines.find((row) => row.id === source.costLineId) ?? null,
      )
      if (
        line.inclusion !== 'included' ||
        line.recognitionBasis !== input.basis ||
        line.period.timeZone !== input.period.timeZone ||
        Date.parse(line.period.start) !== Date.parse(input.period.start) ||
        Date.parse(line.period.end) !== Date.parse(input.period.end) ||
        line.cost.status !== 'calculated'
      )
        throw new PlatformError('VALIDATION_FAILED')
      const item = { ...input.scope, id: line.economicEventId, cost: line.cost.value }
      if (source.kind === 'direct')
        direct.push({ ...item, removed: source.removed, removable: source.removable })
      else {
        if (source.removed || source.removable !== null)
          throw new PlatformError('VALIDATION_FAILED')
        shared.push(item)
      }
      hashes.push({ revisionId: value.revision.id, payloadHash: value.revision.payloadHash })
    }
    const allocationImpacts = []
    const comparedSources = new Set<string>()
    for (const change of input.allocationChanges ?? []) {
      const before = await this.deps.investments.readResourceRecord(
        context,
        { scope: input.scope, revisionId: change.beforeRevisionId },
        'allocation',
      )
      const after = await this.deps.investments.readResourceRecord(
        context,
        { scope: input.scope, revisionId: change.afterRevisionId },
        'allocation',
      )
      if (
        !('sourceCostLineId' in before.revision) ||
        !('sourceCostLineId' in after.revision) ||
        !('allocations' in before.result) ||
        !('allocations' in after.result)
      )
        throw new PlatformError('VALIDATION_FAILED')
      const beforeRevision = before.revision,
        afterRevision = after.revision,
        beforeResult = before.result,
        afterResult = after.result
      if (
        beforeRevision.poolRevisionId !== afterRevision.poolRevisionId ||
        beforeRevision.sourceCostLineId !== afterRevision.sourceCostLineId ||
        !beforeResult.total.equals(afterResult.total) ||
        beforeResult.total.currency !== input.currency ||
        !input.sources.some(
          (source) =>
            source.kind === 'shared' &&
            source.resourceRevisionId === beforeRevision.poolRevisionId &&
            source.costLineId === beforeRevision.sourceCostLineId,
        )
      )
        throw new PlatformError('VALIDATION_FAILED')
      if (comparedSources.has(beforeRevision.sourceCostLineId))
        throw new PlatformError('VALIDATION_FAILED')
      comparedSources.add(beforeRevision.sourceCostLineId)
      const recipients = [
        ...new Set([...beforeResult.allocations, ...afterResult.allocations].map((row) => row.id)),
      ]
        .sort()
        .map((id) => {
          const prior =
            beforeResult.allocations.find((row) => row.id === id)?.amount ??
            Money.zero(input.currency)
          const next =
            afterResult.allocations.find((row) => row.id === id)?.amount ??
            Money.zero(input.currency)
          const delta = next.minus(prior)
          return {
            serviceRevisionId: id,
            before: prior,
            after: next,
            delta,
            direction: delta.amount.isNegative()
              ? 'decreased'
              : delta.amount.isPositive()
                ? 'increased'
                : 'unchanged',
          }
        })
      allocationImpacts.push({
        poolRevisionId: beforeRevision.poolRevisionId,
        sourceCostLineId: beforeRevision.sourceCostLineId,
        recipients,
        netSourceChange: afterResult.total.minus(beforeResult.total),
        unallocated: {
          before: beforeResult.unallocated,
          after: afterResult.unallocated,
          delta: afterResult.unallocated.minus(beforeResult.unallocated),
        },
      })
      hashes.push(
        { revisionId: beforeRevision.id, payloadHash: beforeRevision.payloadHash },
        { revisionId: afterRevision.id, payloadHash: afterRevision.payloadHash },
      )
    }
    return this.document(
      'resource-change-preview',
      { ...input, hashes },
      {
        ...input.scope,
        syntheticDependency: true,
        ...organizationCostAfterRemoval(input.scope, input.currency, direct, shared),
        allocationImpacts,
        removalConfidence: 'hypothesis',
        allocationAmountIsAvoidedCost: false,
      },
    )
  }
  async contractTransition(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      currency: string
      period: EnterprisePeriod
      asOf: string
      keep: readonly EnterpriseRevisionRef[]
      change: readonly EnterpriseRevisionRef[]
    },
  ) {
    const read = async (refs: readonly EnterpriseRevisionRef[]) => {
      const ids = new Set<string>(),
        events: CashEvent[] = [],
        contracts = []
      for (const ref of refs) {
        if (ids.has(ref.revisionId)) throw new PlatformError('VALIDATION_FAILED')
        ids.add(ref.revisionId)
        const value = await this.deps.investments.read(
          context,
          { scope: input.scope, entityId: ref.entityId, revisionId: ref.revisionId },
          'contract',
        )
        if (!('paymentEvents' in value.revision) || value.revision.currency !== input.currency)
          throw new PlatformError('VALIDATION_FAILED')
        contracts.push({
          revisionId: value.revision.id,
          payloadHash: value.revision.payloadHash,
          termination: value.revision.termination,
          confidence: value.revision.status === 'executed' ? 'confirmed' : 'hypothesis',
        })
        for (const event of value.revision.paymentEvents)
          events.push({ ...event, id: `${ref.revisionId}:${event.id}` })
      }
      return { events, contracts }
    }
    const keep = await read(input.keep),
      change = await read(input.change)
    // 계약의 미지급 의무는 전환안에서도 보존한다. 현재 계약의 due 사건이 누락된 전환은 절감 계산을 보류한다.
    const missingObligations = keep.events
      .filter(
        (event) =>
          event.paymentStatus === 'due' && !change.events.some((row) => row.id === event.id),
      )
      .map((event) => event.id)
    const unknownTerms = [...keep.contracts, ...change.contracts].some(
      (value) => value.termination === 'unknown',
    )
    const comparison = compareContractCashSchedules(
      input.scope,
      input.period,
      input.currency,
      keep.events,
      change.events,
    )
    return this.document(
      'contract-transition-preview',
      { ...input, keep: keep.contracts, change: change.contracts },
      {
        ...input.scope,
        syntheticDependency: [...keep.contracts, ...change.contracts].some(
          (value) => value.confidence === 'hypothesis',
        ),
        cash: {
          keepCash: comparison.keepCash,
          keepOutflow: comparison.keepOutflow,
          switchCash:
            unknownTerms || missingObligations.length
              ? unknownCost('TRANSITION_SCOPE_UNCONFIRMED', ['change'], comparison.switchCash)
              : comparison.switchCash,
          switchOutflow:
            unknownTerms || missingObligations.length
              ? unknownCost('TRANSITION_SCOPE_UNCONFIRMED', ['change'], comparison.switchOutflow)
              : comparison.switchOutflow,
        },
        incrementalOutflow:
          unknownTerms || missingObligations.length
            ? unknownCost(
                unknownTerms ? 'TERMINATION_TERMS_UNCONFIRMED' : 'REMAINING_OBLIGATIONS_OMITTED',
                ['change'],
                comparison.incrementalOutflow,
              )
            : { status: 'calculated', value: comparison.incrementalOutflow },
        periodCost: unknownCost('RECOGNITION_POLICY_UNCONFIRMED', ['recognitionPolicyRevisionId']),
        keepObligations: remainingContractObligations(
          input.scope,
          input.currency,
          keep.events,
          input.asOf,
        ),
        changeObligations: remainingContractObligations(
          input.scope,
          input.currency,
          change.events,
          input.asOf,
        ),
        missingObligations,
      },
    )
  }
  private async source(
    tx: EnterpriseReadPorts,
    input: { scope: EnterpriseScope; currency: string; period: EnterprisePeriod },
    source: FixedCashSource,
  ) {
    if (source.kind === 'contract') {
      const value = required(
        await tx.commercialContracts.getRevision(input.scope, source.revision.revisionId),
      )
      if (value.entityId !== source.revision.entityId || value.currency !== input.currency)
        throw new PlatformError('VALIDATION_FAILED')
      return { value, events: value.paymentEvents }
    }
    const value = required(
      await tx.investmentPlans.getCapitalRevision(input.scope, source.revision.revisionId),
    )
    if (value.entityId !== source.revision.entityId) throw new PlatformError('VALIDATION_FAILED')
    const schedule = capitalCashSchedule(value.plan, value.period, value.payments, value.quotedSale)
    if (value.plan.monthlyOperatingCost.currency !== input.currency)
      throw new PlatformError('VALIDATION_FAILED')
    return { value, events: schedule.events }
  }
  async cashFlow(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      currency: string
      period: EnterprisePeriod
      baselineRevision: EnterpriseRevisionRef
      cashBasis: 'nominal' | 'real'
      rateBasis: 'nominal' | 'real'
      operatingCostsIncluded: boolean
      policy: DiscountPolicy
      sources: readonly FixedCashSource[]
    },
  ) {
    const baseline = await this.deps.investments.read(
      context,
      {
        scope: input.scope,
        entityId: input.baselineRevision.entityId,
        revisionId: input.baselineRevision.revisionId,
      },
      'portfolio',
    )
    const flows: InvestmentCashFlow[] = [],
      fixedSources = []
    const keys = new Set<string>()
    for (const source of input.sources) {
      const key = `${source.scenario}:${source.kind}:${source.revision.revisionId}`
      if (keys.has(key)) throw new PlatformError('VALIDATION_FAILED')
      keys.add(key)
      // 현재 권한은 원본 근거를 포함한 leaf read에서 검사하고 계산용 packet은 같은 fixed ID로 다시 읽는다.
      if (source.kind === 'contract')
        await this.deps.investments.read(
          context,
          {
            scope: input.scope,
            entityId: source.revision.entityId,
            revisionId: source.revision.revisionId,
          },
          'contract',
        )
      else
        await this.deps.plans.read(
          context,
          {
            scope: input.scope,
            entityId: source.revision.entityId,
            revisionId: source.revision.revisionId,
          },
          'capital',
        )
      const packet = await this.deps.unitOfWork.readSnapshot((tx) => this.source(tx, input, source))
      fixedSources.push({ ...source, payloadHash: packet.value.payloadHash })
      const eventIds = new Set(packet.events.map((event) => event.id))
      if (Object.keys(source.periodIndices).some((id) => !eventIds.has(id)))
        throw new PlatformError('VALIDATION_FAILED')
      for (const event of packet.events)
        flows.push({
          ...event,
          id: `${key}:${event.id}`,
          kind: 'operating_net',
          amount:
            source.scenario === 'baseline'
              ? event.amount.times(Decimal.fromInteger(-1))
              : event.amount,
          ...(source.periodIndices[event.id] === undefined
            ? {}
            : { periodIndex: source.periodIndices[event.id] }),
        })
    }
    const result = evaluateInvestmentCashFlow({
      ...input.scope,
      currency: input.currency,
      reviewPeriod: input.period,
      baselineRevision: input.baselineRevision,
      cashBasis: input.cashBasis,
      rateBasis: input.rateBasis,
      operatingCostsIncluded: input.operatingCostsIncluded,
      flows,
      policy: input.policy,
    })
    return this.document(
      'investment-cash-flow-preview',
      { ...input, baselinePayloadHash: baseline.revision.payloadHash, sources: fixedSources },
      {
        ...result,
        ...input.scope,
        syntheticDependency:
          input.sources.length === 0 ||
          flows.some(
            (flow) =>
              flow.confidence === 'hypothesis' ||
              flow.evidence.some((ref) => ref.dataType === 'synthetic_fixture'),
          ),
        claimEligibility: { realizedRoi: false },
      },
    )
  }
}
