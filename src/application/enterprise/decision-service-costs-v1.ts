import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { TCA_ENGINE_ARTIFACT_HASH } from '@/application/tca/engine-artifact'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { sumDecisionFeedCosts } from '@/domain/enterprise/decision-feed-mapping'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { enterpriseRevisionHash } from './revision-hash'
import type { ReadDecisionServiceInputs } from './use-cases/read-decision-service-inputs'

type Inputs = Awaited<ReturnType<ReadDecisionServiceInputs['execute']>>
import type { DecisionServiceCostSelection } from './dtos/decision-service-inputs'
export type { DecisionServiceCostSelection } from './dtos/decision-service-inputs'
export async function decisionCostDraftId(inputHash: string, key: string, hasher: Hasher) {
  const h = await hasher.sha256Hex(`${inputHash}:${key}`)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
export async function decisionFactEconomicEventId(
  scope: { organizationId: string; dataMode: 'demo' | 'customer' },
  fact: Extract<DecisionFact, { kind: 'billing' }>,
  hasher: Hasher,
) {
  const h = await hasher.sha256Hex(
    canonicalJson({
      policy: 'decision-fact-event/1',
      ...scope,
      sourceId: fact.sourceId,
      key: fact.data.economicEventKey,
    }),
  )
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function decisionFactBillingCategory(
  fact: DecisionFact,
  dependencies: readonly DecisionFact[],
) {
  if (fact.kind !== 'billing') return null
  const usage = dependencies.filter(
    (dependency) =>
      dependency.kind === 'usage' &&
      dependency.operation !== 'cancel' &&
      dependency.serviceKey === fact.serviceKey &&
      sameEnterprisePeriod(dependency.effectivePeriod, fact.effectivePeriod) &&
      dependency.sourceRecordKey === fact.data.usageRecordKey &&
      fact.provenanceRefs.some(
        (ref) =>
          ref.sourceId === dependency.sourceId &&
          ref.sourceRecordKey === dependency.sourceRecordKey &&
          ref.sourceRevision === dependency.sourceRevision,
      ),
  )
  if (usage.length !== 1 || usage[0]!.kind !== 'usage') return null
  return usage[0]!.data.unit === 'gpu_hour' ? ('compute' as const) : ('model_api' as const)
}

/** 원장 초안의 계산만 수행합니다. 근거의 권리 검토·원장 저장·평가 고정을 생성하지 않습니다. */
export async function calculateDecisionServiceCostsV1(
  inputs: Inputs,
  selection: DecisionServiceCostSelection,
  context: RequestContext,
  hasher: Hasher,
  engineArtifactHash = TCA_ENGINE_ARTIFACT_HASH,
) {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  if (
    !isCurrencyCode(selection.currency) ||
    !['nominal_cash', 'period_cost'].includes(selection.recognitionBasis)
  )
    throw new PlatformError('VALIDATION_FAILED')
  const inputManifest = {
    policyVersion: 'decision-fact-costs/1' as const,
    engineArtifactHash,
    sourceFingerprint: inputs.fingerprint,
    sourceManifestHash: inputs.inputManifestHash,
    ...selection,
  }
  const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
  // 초안 내부 식별자는 내용으로 만들며 저장된 개정의 ID로 표시하지 않습니다.
  const id = (key: string) => decisionCostDraftId(inputHash, key, hasher)
  const scope = { organizationId: inputs.organizationId, dataMode: inputs.dataMode }
  const metadata = async (key: string) => ({
    ...scope,
    id: await id(key),
    entityId: await id(`${key}:entity`),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: context.now.toISOString(),
    createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
  })
  const exclusions: { sourceId: string; sourceRecordKey: string; reason: string }[] = []
  const candidates: {
    entry: Inputs['entries'][number]
    categoryId: 'model_api' | 'compute'
    amount: string
  }[] = []
  const requestedBasis = selection.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost'
  for (const entry of inputs.entries) {
    const fact = entry.fact
    if (!fact || fact.kind !== 'billing') continue
    const exclude = (reason: string) =>
      exclusions.push({ sourceId: fact.sourceId, sourceRecordKey: fact.sourceRecordKey, reason })
    if (fact.data.currency !== selection.currency) {
      exclude('CURRENCY_NOT_CONVERTED')
      continue
    }
    if (fact.data.recognitionBasis !== requestedBasis) {
      exclude('RECOGNITION_BASIS_DIFFERENT')
      continue
    }
    const target = entry.allocation?.allocations.find((row) => row.serviceId === inputs.service.id)
    if (
      entry.state !== 'current' ||
      !entry.allocation ||
      !['mapped', 'partially_mapped'].includes(entry.allocation.status) ||
      target?.serviceRevisionId !== inputs.service.revisionId ||
      target.value === null ||
      entry.issues.some((issue) =>
        ['FACT_PERIOD_NOT_CONTAINED', 'TARGET_UNMAPPED', 'TARGET_REVISION_DIFFERENT'].includes(
          issue,
        ),
      )
    ) {
      exclude('SOURCE_NOT_ELIGIBLE')
      continue
    }
    const categoryId = decisionFactBillingCategory(
      fact,
      inputs.dependencies.map((row) => row.fact),
    )
    if (categoryId === null) {
      exclude('COST_CATEGORY_UNCONFIRMED')
      continue
    }
    candidates.push({ entry, categoryId, amount: target.value })
  }
  const groups = new Map<string, typeof candidates>()
  for (const candidate of candidates) {
    const fact = candidate.entry.fact!
    if (fact.kind !== 'billing') throw new PlatformError('INTEGRITY_VIOLATION')
    const key = canonicalJson([fact.sourceId, fact.data.economicEventKey])
    groups.set(key, [...(groups.get(key) ?? []), candidate])
  }
  const boundaryValue: CostBoundaryRevision = {
    ...(await metadata('boundary')),
    target: {
      type: 'service',
      serviceId: inputs.service.id,
      serviceRevisionId: inputs.service.revisionId,
    },
    period: inputs.period,
    reportingCurrency: selection.currency,
    recognitionBasis: selection.recognitionBasis,
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: candidates.some((row) => row.categoryId === categoryId) ? 'included' : 'unknown',
      reason: null,
      ownerRole: '원가 담당자',
    })),
    expectedInputs: [],
  }
  const boundary = {
    ...boundaryValue,
    payloadHash: await enterpriseRevisionHash(boundaryValue, hasher),
  }
  const lines: CostLineRevision[] = []
  const sources: {
    lineDraftId: string
    capturedId: string | null
    mapping: Inputs['entries'][number]['mapping']
    usageIds: string[]
  }[] = []
  for (const [key, rows] of groups) {
    let conflict = false
    try {
      sumDecisionFeedCosts(
        rows.map((row) => row.entry.allocation!),
        { kind: 'services', serviceIds: [inputs.service.id] },
      )
    } catch (error) {
      if (!(error instanceof InvalidInputError)) throw error
      conflict = true
    }
    const signatures = new Set(
      rows.map((row) => {
        const fact = row.entry.fact!
        if (fact.kind !== 'billing') throw new PlatformError('INTEGRITY_VIOLATION')
        return canonicalJson({
          amount: row.amount,
          category: row.categoryId,
          period: fact.effectivePeriod,
          chargeType: fact.data.chargeType,
          paidAt: fact.data.paidAt,
          estimated: fact.data.estimated,
        })
      }),
    )
    if (conflict || signatures.size !== 1) {
      for (const { entry } of rows)
        exclusions.push({
          sourceId: entry.fact!.sourceId,
          sourceRecordKey: entry.fact!.sourceRecordKey,
          reason: 'ECONOMIC_EVENT_CONFLICT',
        })
      continue
    }
    const { entry, categoryId, amount } = rows[0]!
    const fact = entry.fact!
    if (fact.kind !== 'billing') throw new PlatformError('INTEGRITY_VIOLATION')
    const value = Money.of(Decimal.parse(amount), fact.data.currency)
    const issues = [...new Set(rows.flatMap((row) => row.entry.issues))]
    const line: CostLineRevision = {
      ...(await metadata(key)),
      schemaVersion: 3,
      boundaryRevisionId: boundary.id,
      economicEventId: await decisionFactEconomicEventId(scope, fact, hasher),
      sourceDecisionFact: {
        policyVersion: 'decision-fact-costs/1',
        inputFingerprint: inputs.fingerprint,
        fact: {
          sourceId: fact.sourceId,
          sourceRecordKey: fact.sourceRecordKey,
          sourceRevision: fact.sourceRevision,
          payloadHash: fact.payloadHash,
          recordId: entry.capturedId!,
        },
        mapping: { revisionId: entry.mapping!.id, payloadHash: entry.mapping!.payloadHash },
        dependencies: inputs.dependencies
          .filter(({ fact: dep }) =>
            fact.provenanceRefs.some(
              (ref) =>
                ref.sourceId === dep.sourceId &&
                ref.sourceRecordKey === dep.sourceRecordKey &&
                ref.sourceRevision === dep.sourceRevision,
            ),
          )
          .map(({ id: recordId, fact: dep }) => ({
            recordId,
            sourceId: dep.sourceId,
            sourceRecordKey: dep.sourceRecordKey,
            sourceRevision: dep.sourceRevision,
            payloadHash: dep.payloadHash,
          })),
        history: entry.lineage.revisions,
        limitations: issues,
      },
      sourceLineKey: `decision-fact:${await hasher.sha256Hex(key)}`,
      categoryId,
      legacyComponent: 'compute',
      tags: ['decision-fact-costs/1'],
      origin: 'organization_record',
      provenance: { sourceKind: fact.sourceKind, syntheticDependency: inputs.syntheticDependency },
      evidenceLevel: fact.data.estimated || inputs.syntheticDependency ? 'assumed' : 'reported',
      chargeType:
        fact.data.chargeType === 'credit' || fact.data.chargeType === 'refund'
          ? fact.data.chargeType
          : 'charge',
      originalAmount: issues.length
        ? unknownCost('FACT_INPUT_PARTIAL', issues, value)
        : calculatedCost(value),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: fact.effectivePeriod,
      cashDate: fact.data.paidAt,
      recognitionPolicy: 'as_reported',
      recurrence: fact.data.chargeType === 'fixed' ? 'recurring' : 'metered',
      inclusion: 'separate',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: '원가 담당자',
      taxRecoverable: null,
      evidence: [],
      assumptions: [
        inputs.syntheticDependency
          ? '합성 시연 원천과 고정 서비스 배부를 사용합니다. 전체 비용이나 실제 고객 실측을 뜻하지 않습니다.'
          : '고정 원천과 서비스 배부를 사용합니다. 확인된 청구 부분합은 전체 비용을 뜻하지 않습니다.',
      ],
    }
    const fixed = { ...line, payloadHash: await enterpriseRevisionHash(line, hasher) }
    lines.push(fixed)
    sources.push({
      lineDraftId: line.id,
      capturedId: entry.capturedId,
      mapping: entry.mapping,
      usageIds: inputs.dependencies
        .filter(
          ({ fact: usage }) =>
            usage.kind === 'usage' &&
            fact.provenanceRefs.some(
              (ref) =>
                ref.sourceId === usage.sourceId &&
                ref.sourceRecordKey === usage.sourceRecordKey &&
                ref.sourceRevision === usage.sourceRevision,
            ),
        )
        .map((row) => row.id),
    })
  }
  const ledgerValue: CostLedgerRevision = {
    ...(await metadata('ledger')),
    boundaryRevisionId: boundary.id,
    lines,
  }
  const ledger = { ...ledgerValue, payloadHash: await enterpriseRevisionHash(ledgerValue, hasher) }
  const calculated = evaluateCostLedger(boundary, ledger)
  const result = {
    ...calculated,
    total: tcaCostDto(calculated.total),
    unallocated: tcaCostDto(calculated.unallocated),
    syntheticDependency: inputs.syntheticDependency,
    rows: calculated.rows.map(({ lineRevisionId, ...row }, index) => ({
      ...row,
      lineDraftId: lineRevisionId,
      categoryId: lines[index]!.categoryId,
      cost: tcaCostDto(row.cost),
    })),
    sources,
    exclusions,
  }
  const resultHash = await hasher.sha256Hex(canonicalJson(result))
  const view = {
    format: 'ai-cost-dashboard/decision-service-costs' as const,
    version: 1 as const,
    ...scope,
    service: inputs.service,
    period: inputs.period,
    ...selection,
    coverage: 'mapped_sources_only' as const,
    persisted: false as const,
    inputManifest,
    inputHash,
    resultHash,
    fingerprint: await hasher.sha256Hex(canonicalJson({ inputHash, resultHash })),
    ...result,
    warnings: [
      ...inputs.warnings,
      ...(exclusions.length ? ['COST_INPUTS_EXCLUDED'] : []),
      'COST_COVERAGE_UNCONFIRMED',
    ],
  }
  return { view, boundary, ledger }
}
