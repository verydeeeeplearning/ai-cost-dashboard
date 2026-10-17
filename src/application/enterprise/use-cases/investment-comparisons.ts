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
import { organizationCostAfterRemoval } from '@/domain/enterprise/resource-pool'
import {
  evaluateContractTransitionTimeline,
  type FixedTransitionContract,
} from '@/domain/enterprise/contract-transition-timeline'
import { enterpriseRevisionHash } from '../revision-hash'
import { contractTransitionResultDto } from '../dtos/contract-transition-preview'
import type { ContractTransitionRecognitionReader } from '../ports/contract-transition-recognition-reader'
import {
  evaluateInvestmentCashFlow,
  type InvestmentCashFlow,
} from '@/domain/enterprise/investment-cash-flow'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import { recognizeContractPrepayment } from '@/domain/enterprise/contract-consumption'
import { remainingContractObligations } from '@/domain/enterprise/contract-cash-schedule'
import type { ContractTransitionWire } from '../dtos/contract-transition-preview'
import type { EnterpriseUnitOfWork, EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import { EnterpriseInvestments } from './investments'
import { EnterpriseInvestmentPlans } from './investment-plans'
import { investmentToJson } from '../dtos/investment-json'
import { enterpriseMonthPosition, enterpriseMonthStart } from '../month-boundary'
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
  /** 선납의 금액·서비스 기간은 고정 사건/정책에서 읽습니다. 환급 선택은 관리 가정입니다. */
  async contractPrepayment(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly contract: EnterpriseRevisionRef
      readonly prepaidEventId: string
      readonly asOfMonth: string
      readonly refundPolicy: 'non_refundable' | 'unknown'
    },
    recognitionReader: ContractTransitionRecognitionReader | null,
  ) {
    const read = async () => {
      const view = await this.deps.investments.read(
        context,
        {
          scope: input.scope,
          entityId: input.contract.entityId,
          revisionId: input.contract.revisionId,
        },
        'contract',
      )
      if (!('paymentEvents' in view.revision)) throw new PlatformError('INTEGRITY_VIOLATION')
      const contract = view.revision
      if (!recognitionReader || !contract.recognitionPolicyRevisionId)
        throw new PlatformError('VALIDATION_BLOCKED', 'RECOGNITION_POLICY_UNCONFIRMED')
      const policy = await recognitionReader.readFixed(
        context,
        input.scope,
        contract.id,
        contract.recognitionPolicyRevisionId,
      )
      if (!policy || policy.method !== 'equal_months')
        throw new PlatformError('VALIDATION_BLOCKED', 'PREPAYMENT_RECOGNITION_POLICY_UNSUPPORTED')
      if (
        (await enterpriseRevisionHash(contract, this.deps.hasher)) !== contract.payloadHash ||
        (await enterpriseRevisionHash(policy, this.deps.hasher)) !== policy.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      evaluateContractTransitionTimeline({
        ...input.scope,
        currency: contract.currency,
        period: contract.effectivePeriod,
        asOf: contract.effectivePeriod.start,
        keep: [{ contract, recognition: policy }],
        change: [{ contract, recognition: policy }],
      })
      return { contract, policy }
    }
    const { contract, policy } = await read()
    const event = required(
      contract.paymentEvents.find((row) => row.id === input.prepaidEventId) ?? null,
    )
    const line = required(policy.lines.find((row) => row.cashEventId === event.id) ?? null)
    if (event.kind !== 'payment' || !event.amount.isNegative() || line.inclusion !== 'included')
      throw new PlatformError('VALIDATION_BLOCKED', 'PREPAYMENT_EVENT_UNCONFIRMED')
    const asOf = enterpriseMonthStart(input.asOfMonth, line.servicePeriod.timeZone)
    const serviceMonths =
      enterpriseMonthPosition(line.servicePeriod.end, line.servicePeriod.timeZone) -
      enterpriseMonthPosition(line.servicePeriod.start, line.servicePeriod.timeZone)
    const elapsed =
      enterpriseMonthPosition(asOf, line.servicePeriod.timeZone) -
      enterpriseMonthPosition(line.servicePeriod.start, line.servicePeriod.timeZone)
    if (elapsed < 0)
      throw new PlatformError('VALIDATION_BLOCKED', 'PREPAYMENT_BEFORE_SERVICE_START')
    const elapsedMonths = Math.min(serviceMonths, elapsed)
    const recognized = recognizeContractPrepayment({
      ...input.scope,
      contractRevision: input.contract,
      confidence: event.confidence,
      evidence: contract.evidence,
      servicePeriod: line.servicePeriod,
      prepaid: event.amount.times(Decimal.fromInteger(-1)),
      serviceMonths,
      elapsedMonths,
      asOf,
      futurePayments: contract.paymentEvents.filter((row) => row.id !== event.id),
      refund: { kind: input.refundPolicy },
    })
    const result = {
      ...input.scope,
      asOf,
      asOfMonth: input.asOfMonth,
      policyVersion: 'contract-prepayment-preview/1' as const,
      servicePeriod: line.servicePeriod,
      serviceMonths,
      elapsedMonths,
      prepaidBasis: recognized.paid,
      paymentStatus: event.paymentStatus,
      paymentConfirmed: event.paymentStatus === 'paid' && event.confidence === 'confirmed',
      confidence: event.confidence,
      monthlyRecognition: recognized.monthlyRecognition,
      recognized: recognized.recognized,
      unused: recognized.unused,
      futurePayments: recognized.futurePayments,
      contractObligations: remainingContractObligations(
        input.scope,
        contract.currency,
        contract.paymentEvents,
        asOf,
      ),
      refundable: recognized.refundable,
      refundPolicy: input.refundPolicy,
      refundBasis: 'management_assumption' as const,
      paymentCreated: false as const,
      syntheticDependency: contract.status !== 'executed' || policy.provenance.syntheticDependency,
      claimEligibility: { actualRefund: false as const, realizedSavings: false as const },
    }
    const document = await this.document(
      'contract-prepayment-preview',
      {
        ...input,
        contractHash: contract.payloadHash,
        recognitionPolicyRevisionId: policy.id,
        recognitionHash: policy.payloadHash,
        asOf,
        serviceMonths,
        elapsedMonths,
      },
      result,
    )
    const current = await read()
    if (
      current.contract.payloadHash !== contract.payloadHash ||
      current.policy.payloadHash !== policy.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      ...document,
      result: investmentToJson(result) as ContractTransitionWire<typeof result>,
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
    recognitionReader: ContractTransitionRecognitionReader | null = null,
  ) {
    const packets = new Map<string, FixedTransitionContract>()
    const refs = new Map<string, EnterpriseRevisionRef>()
    const read = async (values: readonly EnterpriseRevisionRef[]) => {
      const fixed: FixedTransitionContract[] = []
      for (const ref of values) {
        const key = `${ref.entityId.toLowerCase()}:${ref.revisionId.toLowerCase()}`
        let packet = packets.get(key)
        if (!packet) {
          const value = await this.deps.investments.read(
            context,
            { scope: input.scope, entityId: ref.entityId, revisionId: ref.revisionId },
            'contract',
          )
          if (!('paymentEvents' in value.revision)) throw new PlatformError('INTEGRITY_VIOLATION')
          const contract = value.revision
          const recognition =
            contract.recognitionPolicyRevisionId !== null && recognitionReader
              ? await recognitionReader.readFixed(
                  context,
                  input.scope,
                  contract.id,
                  contract.recognitionPolicyRevisionId,
                )
              : null
          if (
            recognition &&
            (await enterpriseRevisionHash(recognition, this.deps.hasher)) !==
              recognition.payloadHash
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          packet = { contract, recognition }
          packets.set(key, packet)
          refs.set(key, ref)
        }
        fixed.push(packet)
      }
      return fixed
    }
    const keep = await read(input.keep),
      change = await read(input.change)
    const result = evaluateContractTransitionTimeline({
      ...input.scope,
      currency: input.currency,
      period: input.period,
      asOf: input.asOf,
      keep,
      change,
    })
    const manifest = (values: readonly FixedTransitionContract[]) =>
      values.map(({ contract, recognition }) => ({
        entityId: contract.entityId,
        revisionId: contract.id,
        payloadHash: contract.payloadHash,
        recognitionPolicyRevisionId: contract.recognitionPolicyRevisionId,
        recognitionHash: recognition?.payloadHash ?? null,
      }))
    const document = await this.document(
      'contract-transition-preview',
      {
        ...input,
        transitionPolicyVersion: result.policyVersion,
        keep: manifest(keep),
        change: manifest(change),
      },
      result,
    )
    // 서로 다른 고정 참조 조회 중 권리가 회수되면 민감 결과를 반환하지 않는다.
    for (const [key, ref] of refs) {
      await this.deps.investments.read(
        context,
        { scope: input.scope, entityId: ref.entityId, revisionId: ref.revisionId },
        'contract',
      )
      const packet = packets.get(key)!
      if (recognitionReader && packet.recognition) {
        const current = await recognitionReader.readFixed(
          context,
          input.scope,
          packet.contract.id,
          packet.recognition.id,
        )
        if (
          !current ||
          current.payloadHash !== packet.recognition.payloadHash ||
          (await enterpriseRevisionHash(current, this.deps.hasher)) !== current.payloadHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    }
    return { ...document, result: contractTransitionResultDto(result) }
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
      await tx.investmentPlans.getCapitalRevisionForProcessing(
        input.scope,
        source.revision.revisionId,
      ),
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
    const document = await this.document(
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
    // 계산 중 권한이 바뀌었어도 과거 처리 허용 결과를 응답하지 않습니다.
    for (const source of input.sources.filter((row) => row.kind === 'capital')) {
      await this.deps.plans.read(
        context,
        {
          scope: input.scope,
          entityId: source.revision.entityId,
          revisionId: source.revision.revisionId,
        },
        'capital',
      )
      await this.deps.unitOfWork.readSnapshot(async (tx) => {
        required(
          await tx.investmentPlans.getCapitalRevisionForProcessing(
            input.scope,
            source.revision.revisionId,
          ),
        )
      })
    }
    return document
  }
}
