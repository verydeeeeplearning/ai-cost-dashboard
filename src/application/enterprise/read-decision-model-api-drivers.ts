import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { calculateAssistedOperatingTime } from '@/domain/enterprise/operating-time'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { decisionDemandSegment } from '@/domain/enterprise/decision-sensitivity-economics'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type { DecisionAnalysisPublicInputs } from './ports/decision-analysis-public-inputs'
import type { DecisionModelApiDriverBasis } from './decision-model-api-drivers'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { DecisionModelCostSource } from '@/domain/tca/decision-model-cost-source'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { HydrateDecisionSensitivity } from './use-cases/hydrate-decision-sensitivity'

/** 고정 native API 행 또는 해당 평가의 고정 기준 모델만 읽습니다. 임의 현재 모델이나 최신 가격을 선택하지 않습니다. */
export async function readDecisionModelApiDriverBasis(input: {
  context: RequestContext
  boundary: CostBoundaryRevision
  ledger: CostLedgerRevision
  tx: EnterpriseReadPorts
  hasher: Hasher
  publicReferences?: DecisionAnalysisPublicInputs
  modelReferences?: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
  reference?: {
    readonly evaluationRunId: string
    readonly evaluationFingerprint: string
    readonly caseRevision: DecisionCaseRevision
  }
}): Promise<DecisionModelApiDriverBasis | null> {
  const { context, boundary, ledger, tx } = input
  if (
    !boundary.categoryScope.some(
      (category) => category.categoryId === 'model_api' && category.status === 'included',
    )
  )
    return null
  const lines = ledger.lines.filter(
    (line) =>
      line.sourceDecisionModel &&
      ['input_tokens', 'output_tokens'].includes(line.sourceDecisionModel.rowKind) &&
      line.categoryId === 'model_api' &&
      line.inclusion === 'separate',
  )
  if (!tx.analysisModels || !input.publicReferences || boundary.recognitionBasis === 'nominal_cash')
    return null
  if (
    lines.some(
      (line) =>
        line.fx !== null ||
        line.scope.kind === 'shared_pool' ||
        !sameEnterprisePeriod(line.servicePeriod, boundary.period),
    )
  )
    return null
  let fixed: DecisionAnalysisModel | null
  let baseDemand: DecisionModelCostSource['baseDemand']
  let alternativeRevisionId: string
  if (lines.length) {
    if (!tx.decisionModelCostAccess) return null
    await tx.decisionModelCostAccess.requireAccess(context, boundary, lines, 'read')
    const source = lines[0]!.sourceDecisionModel!
    if (new Set(lines.map((line) => line.sourceDecisionModel!.rowKind)).size !== lines.length)
      return null
    if (
      lines.some(
        (line) =>
          canonicalJson(line.sourceDecisionModel!.model) !== canonicalJson(source.model) ||
          line.sourceDecisionModel!.alternativeRevisionId !== source.alternativeRevisionId ||
          canonicalJson(line.sourceDecisionModel!.baseDemand) !== canonicalJson(source.baseDemand),
      )
    )
      return null
    fixed = await tx.analysisModels.getByManifestHash(boundary, source.model.sourceManifestHash)
    if (
      !fixed ||
      fixed.id !== source.model.id ||
      fixed.payloadHash !== source.model.hash ||
      fixed.sourceManifestHash !== source.model.sourceManifestHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    baseDemand = source.baseDemand
    alternativeRevisionId = source.alternativeRevisionId
  } else {
    if (!input.reference || !input.modelReferences) return null
    const ref = input.reference
    fixed = await tx.analysisModels.getByEvaluation(boundary, ref.evaluationRunId)
    if (!fixed) return null
    if (
      fixed.selection.evaluationRunId !== ref.evaluationRunId ||
      fixed.evaluationFingerprint !== ref.evaluationFingerprint ||
      fixed.selection.caseRevisionId !== ref.caseRevision.id ||
      fixed.selection.caseId !== ref.caseRevision.entityId ||
      fixed.policy.baselineAlternativeId !== ref.caseRevision.baselineAlternativeRevisionId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await input.modelReferences.requireFixedAccess(context, fixed, tx, 'read')
    alternativeRevisionId = fixed.policy.baselineAlternativeId
    const base = fixed.policy.parameters.find((parameter) => parameter.id === 'demand')?.values.base
    if (base === null || base === undefined) return null
    const demand = fixed.model.template.demand
    baseDemand = {
      value: base,
      multiplier: fixed.model.demandMultiplier,
      total: Decimal.parse(base).times(Decimal.parse(fixed.model.demandMultiplier)).toString(),
      unit: demand.unit,
      populationId: demand.populationId,
    }
  }
  assertSameEnterpriseScope(boundary, fixed)
  if (
    !sameEnterprisePeriod(fixed.policy.period, boundary.period) ||
    fixed.publicConversion.reportCurrency !== boundary.reportingCurrency
  )
    return null
  const alternative = decisionDemandSegment(fixed.model, baseDemand.value)?.alternatives.find(
    (value) => value.id === alternativeRevisionId,
  )
  const operating = alternative?.operating
  const binding = fixed.selection.alternatives.find(
    (value) => value.alternativeRevisionId === alternativeRevisionId,
  )
  if (
    !operating ||
    !binding ||
    baseDemand.multiplier !== fixed.model.demandMultiplier ||
    operating.inputPricePerMillion.currency !== boundary.reportingCurrency ||
    operating.outputPricePerMillion.currency !== boundary.reportingCurrency
  )
    return null
  if (
    (Decimal.parse(operating.assumptions.inputTokensPerCall).isPositive() &&
      (binding.inputPriceRevisionId === null ||
        (lines.length > 0 &&
          !lines.some((line) => line.sourceDecisionModel!.rowKind === 'input_tokens')))) ||
    (Decimal.parse(operating.assumptions.outputTokensPerCall).isPositive() &&
      (binding.outputPriceRevisionId === null ||
        (lines.length > 0 &&
          !lines.some((line) => line.sourceDecisionModel!.rowKind === 'output_tokens'))))
  )
    return null
  // 평가·결과 정의·운영 모델의 범위가 다르면 조건부 대입의 적용 근거가 없습니다.
  if (input.reference) {
    const c = input.reference.caseRevision
    if (!tx.operations || !binding.operatingRevisionId || !c.outcomeDefinitionRevisionId)
      return null
    const op = await tx.operations.getRevision(boundary, binding.operatingRevisionId)
    const definition = await tx.measurements.getOutcomeDefinition(
      boundary,
      c.outcomeDefinitionRevisionId,
    )
    if (
      !op ||
      op.kind !== 'operating_model' ||
      !definition ||
      !sameEnterprisePeriod(c.period, boundary.period) ||
      !sameEnterprisePeriod(op.model.period, boundary.period) ||
      !sameEnterprisePeriod(definition.period, boundary.period) ||
      definition.serviceId !== op.serviceId ||
      !c.targets.some(
        (t) =>
          t.type === 'service' &&
          t.serviceId === op.serviceId &&
          t.serviceRevisionId === op.serviceRevisionId,
      ) ||
      definition.unit !== baseDemand.unit ||
      definition.populationId !== baseDemand.populationId ||
      op.assisted.demand.unit !== baseDemand.unit ||
      op.assisted.demand.populationId !== baseDemand.populationId ||
      !Decimal.parse(op.assisted.demand.value).equals(Decimal.parse(baseDemand.total)) ||
      !Decimal.parse(fixed.model.template.demand.value).equals(Decimal.parse(baseDemand.total))
    )
      return null
  }
  const priceIds = [
    ...new Set(
      fixed.selection.alternatives.flatMap((value) =>
        [value.inputPriceRevisionId, value.outputPriceRevisionId].filter(
          (id): id is string => id !== null,
        ),
      ),
    ),
  ].sort()
  const publicInputs = await input.publicReferences.read(
    context,
    {
      scope: { organizationId: boundary.organizationId, dataMode: boundary.dataMode },
      period: fixed.policy.period,
      temporalPolicy: fixed.selection.temporalPolicy,
      priceIds,
      fxId: fixed.selection.fxRevisionId,
      purpose: 'read',
    },
    tx,
  )
  if (
    publicInputs.snapshotHash !== fixed.publicSnapshotHash ||
    publicInputs.prices.some(
      ({ id, price }) =>
        !fixed.sourcePins.some(
          (pin) => pin.kind === 'public_price' && pin.id === id && pin.hash === price.contentHash,
        ),
    )
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const prices = [binding.inputPriceRevisionId, binding.outputPriceRevisionId].map((id) =>
    id === null ? null : (publicInputs.prices.find((value) => value.id === id)?.price ?? null),
  )
  const exemplar = prices.find((price) => price?.modelId !== null && price?.modelId !== undefined)
  if (
    !exemplar?.modelId ||
    prices.some(
      (price) =>
        price &&
        (price.modelId !== exemplar.modelId ||
          price.provider !== exemplar.provider ||
          price.channel !== exemplar.channel ||
          price.region !== exemplar.region),
    )
  )
    return null
  if (
    (prices[0] && prices[0].dimension !== 'input_token') ||
    (prices[1] && prices[1].dimension !== 'output_token')
  )
    return null
  for (const [id, amount] of [
    [binding.inputPriceRevisionId, operating.inputPricePerMillion.amount.toString()],
    [binding.outputPriceRevisionId, operating.outputPricePerMillion.amount.toString()],
  ] as const) {
    const rate =
      id === null
        ? null
        : fixed.publicConversion.prices.find((price) => price.id === id)?.convertedPerMillion
    if (id !== null && (!rate || !Decimal.parse(rate).equals(Decimal.parse(amount))))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const calculated = calculateAssistedOperatingTime({
    ...operating.assumptions,
    demand: { ...operating.assumptions.demand, value: baseDemand.total },
  })
  const key = `model-${(await input.hasher.sha256Hex(canonicalJson({ provider: exemplar.provider, modelId: exemplar.modelId, channel: exemplar.channel, region: exemplar.region }))).slice(0, 32)}`
  const publicSnapshotKey = canonicalJson({
    sources: [...new Set(publicInputs.sources.map((value) => value.sourceRevisionId))].sort(),
    fxId: fixed.selection.fxRevisionId,
    fixedRate: fixed.publicConversion.fixedRate,
  })
  if (!publicInputs.sources.length) return null
  return {
    scopeKey: canonicalJson({
      period: boundary.period,
      definitionRevisionId: input.reference?.caseRevision.outcomeDefinitionRevisionId ?? null,
      services: input.reference?.caseRevision.targets.filter((t) => t.type === 'service') ?? [],
      demandDomain: fixed.selection.demandDomain,
    }),
    interpretation: 'conditional_model_api_cost',
    model: {
      modelId: exemplar.modelId,
      provider: exemplar.provider,
      channel: exemplar.channel,
      region: exemplar.region,
    },
    key,
    requests: baseDemand.total,
    retryRequests: calculated.calls.minus(calculated.inquiries).toString(),
    inputTokensPerRequest: operating.assumptions.inputTokensPerCall,
    outputTokensPerRequest: operating.assumptions.outputTokensPerCall,
    inputPerMillion: operating.inputPricePerMillion.amount.toString(),
    outputPerMillion: operating.outputPricePerMillion.amount.toString(),
    currency: boundary.reportingCurrency,
    publicSnapshotKey,
    publicObservedAt:
      publicInputs.sources
        .map((value) => value.observedAt)
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? '',
    fixedAt: fixed.createdAt,
    pins: [
      { kind: 'input_snapshot', id: fixed.id, payloadHash: fixed.payloadHash },
      ...publicInputs.prices.map(({ id, price }) => ({
        kind: 'public_reference' as const,
        id,
        payloadHash: price.contentHash,
      })),
    ],
    cacheBasis: 'not_in_fixed_model',
    unit: baseDemand.unit,
    populationId: baseDemand.populationId,
  }
}
