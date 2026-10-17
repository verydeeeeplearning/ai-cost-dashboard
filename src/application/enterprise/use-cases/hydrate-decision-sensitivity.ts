import { calculateDecisionRoleLabor } from '@/domain/enterprise/decision-role-labor'
import type { DecisionAnalysisRolePhaseBinding } from '@/domain/enterprise/decision-labor-phase'
import {
  requireEvidenceReferenceAccess,
  evidenceTargets,
} from '@/application/enterprise/evidence-reference-access'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  DECISION_ANALYSIS_MODEL_POLICY,
  DECISION_ANALYSIS_LABOR_MODEL_POLICY,
  DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY,
  type DecisionAnalysisModel,
  type FixDecisionAnalysisModelInput,
} from '@/domain/enterprise/decision-analysis-model'
import type {
  DecisionAnalysisFixedInput,
  DecisionAnalysisParameters,
} from '@/domain/enterprise/analysis-job'
import {
  assertDecisionDemandModel,
  type DecisionDemandModel,
} from '@/domain/enterprise/decision-sensitivity-economics'
import {
  prepareDecisionEstimation,
  type DecisionEstimationPolicy,
} from '@/domain/enterprise/decision-estimation-policy'
import type { OperatingModelRecord } from '@/domain/enterprise/operating-revisions'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { DecisionAnalysisPublicInputs } from '../ports/decision-analysis-public-inputs'
import type { DecisionAnalysisLaborInputs } from '../ports/decision-analysis-labor-inputs'
import { operatingToJson } from '../dtos/operating-records'
import type { EnterpriseDecisions } from './decisions'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from './evaluate-decision-sensitivity'

export function decisionAnalysisModelManifest(
  value: Pick<
    DecisionAnalysisModel,
    | 'selection'
    | 'evaluationFingerprint'
    | 'sourcePins'
    | 'publicSnapshotHash'
    | 'publicSources'
    | 'publicConversion'
    | 'modelPolicy'
    | 'model'
    | 'policy'
  >,
) {
  return {
    selection: value.selection,
    evaluationFingerprint: value.evaluationFingerprint,
    sourcePins: value.sourcePins,
    publicSnapshotHash: value.publicSnapshotHash,
    publicSources: value.publicSources,
    publicConversion: value.publicConversion,
    modelPolicy: value.modelPolicy,
    model: value.model,
    policy: value.policy,
  }
}
export class HydrateDecisionSensitivity {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly decisions: EnterpriseDecisions
      readonly publicReferences: DecisionAnalysisPublicInputs
      readonly publicLaborReferences?: DecisionAnalysisLaborInputs
    },
  ) {}
  private hash(v: unknown) {
    return this.deps.hasher.sha256Hex(canonicalJson(operatingToJson(v)))
  }
  private async labor(
    context: RequestContext,
    selection: FixDecisionAnalysisModelInput,
    period: DecisionAnalysisModel['policy']['period'],
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    if (selection.rolePhaseBindings?.length && !selection.laborSelections?.length)
      throw new PlatformError('VALIDATION_REQUIRED', 'ROLE_WAGE_SELECTION_REQUIRED')
    if (!selection.laborSelections?.length) return []
    if (
      !selection.rolePhaseBindings?.length &&
      (selection.laborSelections.some((item) => item.phases !== undefined) ||
        new Set(selection.laborSelections.map((item) => item.alternativeRevisionId)).size !==
          selection.laborSelections.length)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (!this.deps.publicLaborReferences) throw new PlatformError('EVIDENCE_UNAVAILABLE')
    if (
      selection.laborSelections.some(
        (labor) =>
          !selection.alternatives.some(
            (alternative) =>
              alternative.alternativeRevisionId === labor.alternativeRevisionId &&
              alternative.operatingRevisionId !== null,
          ),
      )
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return this.deps.publicLaborReferences.read(
      context,
      { scope: selection.scope, period, selections: selection.laborSelections, purpose },
      tx,
    )
  }
  private async roleBinding(
    context: RequestContext,
    scope: EnterpriseScope,
    op: OperatingModelRecord,
    binding: DecisionAnalysisRolePhaseBinding,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    if (!tx.rolePhaseBindings)
      throw new PlatformError('VALIDATION_REQUIRED', 'ROLE_PHASE_SOURCE_UNAVAILABLE')
    const current = await tx.rolePhaseBindings.read(
      context,
      scope,
      {
        serviceId: op.serviceId,
        operatingRevisionId: op.id,
        operatingHash: op.payloadHash,
        period: op.model.period,
      },
      purpose,
    )
    if (!current) throw new PlatformError('VALIDATION_REQUIRED', 'ROLE_PHASE_SOURCE_UNAVAILABLE')
    const { dataReferences, ...fixed } = current
    if (canonicalJson(fixed) !== canonicalJson(binding))
      throw new PlatformError('FINGERPRINT_CHANGED')
    const roles = op.model.steps
      .filter((step) => step.executionMode !== 'automated')
      .map((step) => step.roleId)
    if (
      binding.phases.some((item) => !roles.includes(item.roleId)) ||
      new Set(binding.phases.map((item) => item.phase)).size !== binding.phases.length
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: dataReferences,
    })
    return binding
  }
  private publicConversion(
    input: Awaited<ReturnType<DecisionAnalysisPublicInputs['read']>>,
    reportCurrency: string,
  ): DecisionAnalysisModel['publicConversion'] {
    const quotedCurrency = input.prices[0]?.price.currency ?? reportCurrency
    const fixedRate =
      quotedCurrency === reportCurrency
        ? '1'
        : input.fx?.from === quotedCurrency && input.fx.to === reportCurrency
          ? input.fx.rate
          : null
    if (fixedRate === null || input.prices.some((p) => p.price.currency !== quotedCurrency))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return {
      quotedCurrency,
      reportCurrency,
      fixedRate,
      appliedTo: 'token_prices_only',
      applicationCount: quotedCurrency === reportCurrency ? 0 : 1,
      roundingPolicy: 'decimal12_half_even',
      prices: input.prices.map(({ id, price }) => ({
        id,
        originalRate: price.rate,
        unitQuantity: price.unitQuantity,
        currency: price.currency,
        convertedPerMillion: parseEnterpriseDecimal(price.rate)
          .times(Decimal.fromInteger(1000000))
          .dividedBy(parseEnterpriseDecimal(price.unitQuantity))
          .times(parseEnterpriseDecimal(fixedRate))
          .toString(),
      })),
    }
  }
  private selection(input: FixDecisionAnalysisModelInput) {
    return {
      ...structuredClone(input),
      demandDomain: {
        min: parseEnterpriseDecimal(input.demandDomain.min).toString(),
        max: parseEnterpriseDecimal(input.demandDomain.max).toString(),
      },
      demandMultiplier: parseEnterpriseDecimal(input.demandMultiplier).toString(),
    }
  }
  validateParameters(parameters: DecisionAnalysisParameters) {
    if (
      parameters.axis !== 'monthly_demand' ||
      parameters.searchResolution === null ||
      !parseEnterpriseDecimal(parameters.searchResolution).isPositive() ||
      !parameters.values.length ||
      parameters.values.length > 1024 ||
      new Set(parameters.values).size !== parameters.values.length ||
      parameters.values.some((v) => parseEnterpriseDecimal(v).isNegative())
    )
      throw new PlatformError('MALFORMED_REQUEST')
  }
  async requireFixedAccess(
    context: RequestContext,
    fixed: DecisionAnalysisModel,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const selection = fixed.selection,
      scope = selection.scope
    const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      context,
      { scope, caseId: selection.caseId, evaluationRunId: selection.evaluationRunId },
      { now: () => context.now.toISOString() },
      tx,
      purpose === 'process' ? 'process' : 'read',
    )
    if (
      evaluation.caseRevisionId !== selection.caseRevisionId ||
      evaluation.document.fingerprint !== fixed.evaluationFingerprint ||
      (await this.hash(decisionAnalysisModelManifest(fixed))) !== fixed.sourceManifestHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (!tx.operations) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const references = []
    for (const binding of selection.alternatives) {
      const alt = await tx.cases.getAlternativeRevision(scope, binding.alternativeRevisionId)
      const pin = fixed.sourcePins.find(
        (p) => p.kind === 'alternative' && p.id === binding.alternativeRevisionId,
      )
      if (
        !alt ||
        alt.caseRevisionId !== selection.caseRevisionId ||
        alt.payloadHash !== pin?.hash ||
        !sameEnterprisePeriod(alt.period, fixed.policy.period) ||
        alt.currency !== fixed.policy.currency
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (purpose === 'internal_report') {
        const owner = await tx.cases.getRevision(scope, selection.caseRevisionId)
        if (!owner) throw new PlatformError('NOT_FOUND')
        await requireEvidenceReferenceAccess(
          tx,
          context,
          scope,
          alt.evidence,
          evidenceTargets([
            ...owner.targets,
            ...alt.components.flatMap((component) => (component.target ? [component.target] : [])),
          ]),
          purpose,
        )
      }
      if (binding.operatingRevisionId) {
        const op = await tx.operations.getRevision(scope, binding.operatingRevisionId)
        if (
          !op ||
          op.kind !== 'operating_model' ||
          op.payloadHash !==
            fixed.sourcePins.find((p) => p.kind === 'operating' && p.id === op.id)?.hash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        references.push(
          ...(await tx.operations.validateSources(op, purpose === 'process' ? 'process' : 'read')),
        )
        if (purpose === 'internal_report')
          await requireEvidenceReferenceAccess(
            tx,
            context,
            scope,
            op.evidenceRefs,
            [
              {
                type: 'business_service',
                entityId: op.serviceId,
                revisionId: op.serviceRevisionId,
              },
            ],
            purpose,
          )
      }
    }
    references.push(
      {
        kind: 'organization' as const,
        organizationId: scope.organizationId,
        dataKind: 'project' as const,
      },
      {
        kind: 'organization' as const,
        organizationId: scope.organizationId,
        dataKind: 'measurement' as const,
      },
    )
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
      references,
    })
    const prices = await this.deps.publicReferences.read(
      context,
      {
        scope,
        period: fixed.policy.period,
        temporalPolicy: selection.temporalPolicy,
        priceIds: [
          ...new Set(
            selection.alternatives
              .flatMap((a) => [a.inputPriceRevisionId, a.outputPriceRevisionId])
              .filter((v): v is string => v !== null),
          ),
        ],
        fxId: selection.fxRevisionId,
        purpose,
      },
      tx,
    )
    if (
      prices.snapshotHash !== fixed.publicSnapshotHash ||
      canonicalJson(prices.sources) !== canonicalJson(fixed.publicSources) ||
      prices.prices.some(
        (p) =>
          p.price.contentHash !==
          fixed.sourcePins.find((pin) => pin.kind === 'public_price' && pin.id === p.id)?.hash,
      ) ||
      (prices.fx &&
        prices.fx.contentHash !==
          fixed.sourcePins.find(
            (pin) => pin.kind === 'public_fx' && pin.id === selection.fxRevisionId,
          )?.hash)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const labor = await this.labor(context, selection, fixed.policy.period, tx, purpose)
    const storedLabor = fixed.model.segments[0]!.alternatives.flatMap(
      (a) => a.roleLaborBases ?? (a.laborBasis ? [a.laborBasis] : []),
    )
    if (
      canonicalJson(
        storedLabor.toSorted((a, b) =>
          `${a.selection.alternativeRevisionId}:${a.selection.roleId}`.localeCompare(
            `${b.selection.alternativeRevisionId}:${b.selection.roleId}`,
          ),
        ),
      ) !==
        canonicalJson(
          labor.toSorted((a, b) =>
            `${a.selection.alternativeRevisionId}:${a.selection.roleId}`.localeCompare(
              `${b.selection.alternativeRevisionId}:${b.selection.roleId}`,
            ),
          ),
        ) ||
      labor.some(
        (basis) =>
          fixed.sourcePins.find(
            (pin) =>
              pin.kind === 'public_labor' &&
              pin.id ===
                (fixed.version === 3
                  ? `${basis.selection.alternativeRevisionId}:${basis.selection.roleId}`
                  : basis.selection.alternativeRevisionId),
          )?.hash !== basis.pinHash,
      ) ||
      fixed.sourcePins.filter((pin) => pin.kind === 'public_labor').length !== labor.length ||
      fixed.version !== (fixed.selection.rolePhaseBindings?.length ? 3 : labor.length ? 2 : 1) ||
      fixed.modelPolicy !==
        (fixed.selection.rolePhaseBindings?.length
          ? DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY
          : labor.length
            ? DECISION_ANALYSIS_LABOR_MODEL_POLICY
            : DECISION_ANALYSIS_MODEL_POLICY)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.verifyProjection(fixed, prices, tx, context, purpose)
    return fixed
  }
  private async verifyProjection(
    fixed: DecisionAnalysisModel,
    publicInputs: Awaited<ReturnType<DecisionAnalysisPublicInputs['read']>>,
    tx: EnterpriseReadPorts,
    context: RequestContext,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const scope = fixed.selection.scope
    const model = fixed.model,
      selection = fixed.selection,
      c = await tx.cases.getRevision(fixed, selection.caseRevisionId),
      segment = model.segments[0]
    if (
      !c ||
      model.segments.length !== 1 ||
      !segment ||
      segment.min !== selection.demandDomain.min ||
      segment.max !== selection.demandDomain.max ||
      model.demandMultiplier !== selection.demandMultiplier ||
      model.template.exchangeRate !== '1' ||
      model.template.sourceCurrency !== c.currency ||
      model.template.reportCurrency !== c.currency ||
      !sameEnterprisePeriod(model.template.demand.period, c.period) ||
      !sameEnterprisePeriod(fixed.policy.period, c.period) ||
      fixed.policy.currency !== c.currency ||
      fixed.policy.costScope !== 'direct_only' ||
      fixed.policy.baselineAlternativeId !== c.baselineAlternativeRevisionId ||
      canonicalJson(fixed.policy.alternativeIds) !== canonicalJson(c.alternativeRevisionIds) ||
      canonicalJson(segment.alternatives.map((a) => a.id)) !==
        canonicalJson(c.alternativeRevisionIds)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      canonicalJson(fixed.publicConversion) !==
      canonicalJson(this.publicConversion(publicInputs, c.currency))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const { contentHash, ...policyBody } = fixed.policy
    if ((await this.hash(policyBody)) !== contentHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const binding of selection.alternatives) {
      const derived = segment.alternatives.find((a) => a.id === binding.alternativeRevisionId)
      if (!derived) throw new PlatformError('INTEGRITY_VIOLATION')
      if (!binding.operatingRevisionId) {
        if (
          derived.operating !== null ||
          derived.fixedCash !== null ||
          derived.capacity !== 'unknown'
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        continue
      }
      const op = await tx.operations!.getRevision(fixed, binding.operatingRevisionId)
      if (
        !op ||
        op.kind !== 'operating_model' ||
        !op.pricing ||
        !sameEnterprisePeriod(op.model.period, c.period) ||
        !c.targets.some(
          (t) =>
            t.type === 'service' &&
            t.serviceId === op.serviceId &&
            t.serviceRevisionId === op.serviceRevisionId,
        ) ||
        !derived.operating ||
        !derived.fixedCash ||
        derived.capacity !== 'not_applicable' ||
        canonicalJson(derived.operating.assumptions) !== canonicalJson(op.assisted) ||
        op.pricing.humanPricePerMinute.currency !== c.currency ||
        op.pricing.additionalCost.currency !== c.currency ||
        !derived.operating.humanPricePerMinute.equals(op.pricing.humanPricePerMinute) ||
        !derived.operating.additionalCost.isZero()
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (derived.roleLaborBases) {
        const roleBinding = selection.rolePhaseBindings?.find(
          (binding) => binding.operatingRevisionId === op.id,
        )
        if (!roleBinding || canonicalJson(roleBinding) !== canonicalJson(derived.rolePhaseBinding))
          throw new PlatformError('INTEGRITY_VIOLATION')
        await this.roleBinding(context, scope, op, roleBinding, tx, purpose)
        calculateDecisionRoleLabor({
          period: c.period,
          assisted: op.assisted,
          declaredRoles: op.model.steps
            .filter((step) => step.executionMode !== 'automated')
            .map((step) => step.roleId!),
          roles: derived.roleLaborBases.map((basis) => ({
            basis,
            phases: basis.selection.phases!,
          })),
          syntheticDependency: fixed.model.syntheticDependency,
        })
      }
      if (derived.laborBasis) {
        const roles = [
          ...new Set(
            op.model.steps
              .filter((step) => step.executionMode !== 'automated')
              .map((step) => step.roleId),
          ),
        ]
        if (roles.length !== 1 || roles[0] !== derived.laborBasis.selection.roleId)
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      const price = (
        id: string | null,
        dimension: 'input_token' | 'output_token',
        tokens: string,
      ) => {
        if (!id && parseEnterpriseDecimal(tokens).isZero()) return Money.zero(c.currency)
        const p = publicInputs.prices.find((v) => v.id === id)?.price
        if (!p || p.dimension !== dimension) throw new PlatformError('INTEGRITY_VIOLATION')
        const rate =
          p.currency === c.currency
            ? '1'
            : publicInputs.fx?.from === p.currency && publicInputs.fx.to === c.currency
              ? publicInputs.fx.rate
              : null
        if (rate === null) throw new PlatformError('INTEGRITY_VIOLATION')
        return Money.of(
          parseEnterpriseDecimal(p.rate)
            .times(Decimal.fromInteger(1000000))
            .dividedBy(parseEnterpriseDecimal(p.unitQuantity))
            .times(parseEnterpriseDecimal(rate)),
          c.currency,
        )
      }
      if (
        !derived.operating.inputPricePerMillion.equals(
          price(binding.inputPriceRevisionId, 'input_token', op.assisted.inputTokensPerCall),
        ) ||
        !derived.operating.outputPricePerMillion.equals(
          price(binding.outputPriceRevisionId, 'output_token', op.assisted.outputTokensPerCall),
        )
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const ref = { entityId: op.entityId, revisionId: op.id },
        expected = {
          ...selection.scope,
          currency: c.currency,
          reviewPeriod: c.period,
          baselineRevision: ref,
          cashBasis: 'nominal',
          rateBasis: 'nominal',
          operatingCostsIncluded: true,
          policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
          flows: op.pricing.additionalCost.isZero()
            ? []
            : [
                {
                  ...selection.scope,
                  id: `operating-fixed:${op.id}`,
                  at: c.period.start,
                  amount: op.pricing.additionalCost.times(Decimal.fromInteger(-1)),
                  kind: 'payment',
                  paymentStatus: 'due',
                  confidence: 'hypothesis',
                  originRevision: ref,
                  evidence: op.evidenceRefs,
                },
              ],
        }
      if (canonicalJson(derived.fixedCash) !== canonicalJson(expected))
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        binding.alternativeRevisionId === c.baselineAlternativeRevisionId &&
        canonicalJson(model.template.demand) !== canonicalJson(op.assisted.demand)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async fix(
    context: RequestContext,
    input: FixDecisionAnalysisModelInput,
    transaction?: EnterpriseTransactionalPorts,
  ): Promise<DecisionAnalysisModel> {
    input = this.selection(input)
    const work = async (tx: EnterpriseTransactionalPorts) => {
      if (!tx.operations || !tx.analysisModels)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const existing = await tx.analysisModels.getByEvaluation(input.scope, input.evaluationRunId)
      if (existing) {
        if (canonicalJson(existing.selection) !== canonicalJson(input))
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return this.requireFixedAccess(context, existing, tx, 'process')
      }
      const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        { scope: input.scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        { now: () => context.now.toISOString() },
        tx,
        'process',
      )
      const c = await tx.cases.getRevision(input.scope, input.caseRevisionId)
      if (
        !c ||
        c.entityId !== input.caseId ||
        evaluation.caseRevisionId !== c.id ||
        !c.baselineAlternativeRevisionId ||
        input.alternatives.length !== c.alternativeRevisionIds.length ||
        new Set(input.alternatives.map((a) => a.alternativeRevisionId)).size !==
          input.alternatives.length ||
        c.alternativeRevisionIds.some(
          (id) => !input.alternatives.some((a) => a.alternativeRevisionId === id),
        )
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (input.temporalPolicy !== 'snapshot_reference')
        throw new PlatformError('VALIDATION_REQUIRED')
      const min = parseEnterpriseDecimal(input.demandDomain.min),
        max = parseEnterpriseDecimal(input.demandDomain.max),
        multiplier = parseEnterpriseDecimal(input.demandMultiplier)
      if (min.isNegative() || min.compare(max) >= 0 || !multiplier.isPositive())
        throw new PlatformError('VALIDATION_REQUIRED')
      const publicInputs = await this.deps.publicReferences.read(
        context,
        {
          scope: input.scope,
          period: c.period,
          temporalPolicy: input.temporalPolicy,
          priceIds: [
            ...new Set(
              input.alternatives
                .flatMap((a) => [a.inputPriceRevisionId, a.outputPriceRevisionId])
                .filter((v): v is string => v !== null),
            ),
          ],
          fxId: input.fxRevisionId,
          purpose: 'process',
        },
        tx,
      )
      const labor = await this.labor(context, input, c.period, tx, 'process')
      const quotedCurrency = publicInputs.prices[0]?.price.currency ?? c.currency,
        sourceCurrency = c.currency
      const fx =
        quotedCurrency === c.currency
          ? '1'
          : publicInputs.fx?.from === quotedCurrency && publicInputs.fx.to === c.currency
            ? publicInputs.fx.rate
            : null
      if (fx === null || !parseEnterpriseDecimal(fx).isPositive())
        throw new PlatformError('VALIDATION_REQUIRED')
      const pins: DecisionAnalysisModel['sourcePins'][number][] = []
      for (const basis of labor)
        pins.push({
          kind: 'public_labor',
          id: input.rolePhaseBindings?.length
            ? `${basis.selection.alternativeRevisionId}:${basis.selection.roleId}`
            : basis.selection.alternativeRevisionId,
          hash: basis.pinHash,
        })
      for (const p of publicInputs.prices) {
        if (p.price.scope.kind !== 'public' || p.price.currency !== quotedCurrency)
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        pins.push({ kind: 'public_price', id: p.id, hash: p.price.contentHash })
      }
      if (publicInputs.fx)
        pins.push({ kind: 'public_fx', id: input.fxRevisionId!, hash: publicInputs.fx.contentHash })
      let baseline: OperatingModelRecord | null = null,
        syntheticDependency = input.scope.dataMode === 'demo'
      const alternatives: DecisionDemandModel['segments'][number]['alternatives'][number][] = []
      for (const altId of c.alternativeRevisionIds) {
        const binding = input.alternatives.find((a) => a.alternativeRevisionId === altId)!,
          alt = await tx.cases.getAlternativeRevision(input.scope, altId)
        if (
          !alt ||
          alt.caseRevisionId !== c.id ||
          !sameEnterprisePeriod(alt.period, c.period) ||
          alt.currency !== c.currency
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        pins.push({ kind: 'alternative', id: alt.id, hash: alt.payloadHash })
        syntheticDependency ||= alt.syntheticDependency
        if (!binding.operatingRevisionId) {
          if (binding.inputPriceRevisionId || binding.outputPriceRevisionId)
            throw new PlatformError('VALIDATION_REQUIRED')
          alternatives.push({ id: alt.id, operating: null, fixedCash: null, capacity: 'unknown' })
          continue
        }
        const op = await tx.operations.getRevision(input.scope, binding.operatingRevisionId)
        if (
          !op ||
          op.kind !== 'operating_model' ||
          !op.pricing ||
          !sameEnterprisePeriod(op.model.period, c.period) ||
          !c.targets.some(
            (t) =>
              t.type === 'service' &&
              t.serviceId === op.serviceId &&
              t.serviceRevisionId === op.serviceRevisionId,
          )
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        assertSameEnterpriseScope(input.scope, op)
        const refs = await tx.operations.validateSources(op, 'process')
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: c.organizationId,
          action: 'enterprise.write',
          references: [
            ...refs,
            { kind: 'organization', organizationId: c.organizationId, dataKind: 'project' },
            { kind: 'organization', organizationId: c.organizationId, dataKind: 'measurement' },
          ],
        })
        pins.push({ kind: 'operating', id: op.id, hash: op.payloadHash })
        const selectedRoleBinding = input.rolePhaseBindings?.find(
          (binding) => binding.operatingRevisionId === op.id,
        )
        const roleLaborBases = selectedRoleBinding
          ? labor.filter((basis) => basis.selection.alternativeRevisionId === alt.id)
          : undefined
        let rolePhaseBinding: DecisionAnalysisRolePhaseBinding | undefined
        if (roleLaborBases?.length) {
          if (!selectedRoleBinding)
            throw new PlatformError('VALIDATION_REQUIRED', 'ROLE_PHASE_SOURCE_UNAVAILABLE')
          rolePhaseBinding = await this.roleBinding(
            context,
            input.scope,
            op,
            selectedRoleBinding,
            tx,
            'process',
          )
          syntheticDependency ||= rolePhaseBinding.syntheticDependency
          for (const basis of roleLaborBases) {
            const phases = rolePhaseBinding.phases
              .filter((item) => item.roleId === basis.selection.roleId)
              .map((item) => item.phase)
            if (
              canonicalJson([...phases].sort()) !==
                canonicalJson([...(basis.selection.phases ?? [])].sort()) ||
              basis.reference.currency !== sourceCurrency
            )
              throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
          }
          calculateDecisionRoleLabor({
            period: c.period,
            assisted: op.assisted,
            declaredRoles: op.model.steps
              .filter((step) => step.executionMode !== 'automated')
              .map((step) => step.roleId!),
            roles: roleLaborBases.map((basis) => ({ basis, phases: basis.selection.phases! })),
            syntheticDependency,
          })
          pins.push({
            kind: 'role_phase_binding',
            id: rolePhaseBinding.sourcePin.id,
            hash: rolePhaseBinding.sourcePin.payloadHash,
          })
        }
        const laborBasis = roleLaborBases
          ? undefined
          : labor.find((basis) => basis.selection.alternativeRevisionId === alt.id)
        if (laborBasis) {
          const roles = [
            ...new Set(
              op.model.steps
                .filter((step) => step.executionMode !== 'automated')
                .map((step) => step.roleId),
            ),
          ]
          if (
            roles.length !== 1 ||
            roles[0] !== laborBasis.selection.roleId ||
            laborBasis.reference.currency !== sourceCurrency
          )
            throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        }
        const price = (
          id: string | null,
          dimension: 'input_token' | 'output_token',
          tokens: string,
        ) => {
          if (parseEnterpriseDecimal(tokens).isZero() && !id) return Money.zero(sourceCurrency)
          const p = publicInputs.prices.find((v) => v.id === id)?.price
          if (
            !p ||
            p.dimension !== dimension ||
            p.currency !== quotedCurrency ||
            !parseEnterpriseDecimal(p.unitQuantity).isPositive()
          )
            throw new PlatformError('VALIDATION_REQUIRED')
          return Money.of(
            parseEnterpriseDecimal(p.rate)
              .times(Decimal.fromInteger(1000000))
              .dividedBy(parseEnterpriseDecimal(p.unitQuantity))
              .times(parseEnterpriseDecimal(fx)),
            sourceCurrency,
          )
        }
        const inputPrice = price(
            binding.inputPriceRevisionId,
            'input_token',
            op.assisted.inputTokensPerCall,
          ),
          outputPrice = price(
            binding.outputPriceRevisionId,
            'output_token',
            op.assisted.outputTokensPerCall,
          )
        const ip = publicInputs.prices.find((v) => v.id === binding.inputPriceRevisionId)?.price,
          oprice = publicInputs.prices.find((v) => v.id === binding.outputPriceRevisionId)?.price
        if (
          ip &&
          oprice &&
          (ip.modelId !== oprice.modelId ||
            ip.provider !== oprice.provider ||
            ip.channel !== oprice.channel ||
            ip.optionId !== oprice.optionId)
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        const convert = (amount: Money) => {
          if (amount.currency !== sourceCurrency)
            throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
          return amount
        }
        const ref = { entityId: op.entityId, revisionId: op.id },
          fixedExpense = convert(op.pricing.additionalCost)
        alternatives.push({
          id: alt.id,
          ...(laborBasis ? { laborBasis } : {}),
          ...(roleLaborBases?.length ? { roleLaborBases, rolePhaseBinding } : {}),
          operating: {
            id: alt.id,
            assumptions: op.assisted,
            inputPricePerMillion: inputPrice,
            outputPricePerMillion: outputPrice,
            humanPricePerMinute: convert(op.pricing.humanPricePerMinute),
            additionalCost: Money.zero(sourceCurrency),
          },
          fixedCash: {
            ...input.scope,
            currency: sourceCurrency,
            reviewPeriod: c.period,
            baselineRevision: ref,
            cashBasis: 'nominal',
            rateBasis: 'nominal',
            operatingCostsIncluded: true,
            policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
            flows: fixedExpense.isZero()
              ? []
              : [
                  {
                    ...input.scope,
                    id: `operating-fixed:${op.id}`,
                    at: c.period.start,
                    amount: fixedExpense.times(Decimal.fromInteger(-1)),
                    kind: 'payment',
                    paymentStatus: 'due',
                    confidence: 'hypothesis',
                    originRevision: ref,
                    evidence: op.evidenceRefs,
                  },
                ],
          },
          capacity: 'not_applicable',
        })
        if (alt.id === c.baselineAlternativeRevisionId) baseline = op
      }
      if (!baseline || alternatives.filter((a) => a.operating && a.fixedCash).length < 2)
        throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_SENSITIVITY_MODEL_REQUIRED')
      const demand = baseline.assisted.demand,
        base = parseEnterpriseDecimal(demand.value).dividedBy(multiplier)
      if (
        base.compare(min) < 0 ||
        base.compare(max) > 0 ||
        alternatives.some(
          (a) =>
            a.operating &&
            (a.operating.assumptions.demand.unit !== demand.unit ||
              a.operating.assumptions.demand.populationId !== demand.populationId ||
              a.operating.assumptions.demand.value !== demand.value),
        )
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const model: DecisionDemandModel = {
        ...input.scope,
        syntheticDependency,
        axisUnit: demand.unit === 'request' ? 'requests_per_month' : 'items_per_month',
        demandMultiplier: multiplier.toString(),
        template: { demand, exchangeRate: '1', sourceCurrency, reportCurrency: c.currency },
        segments: [
          {
            id: 'stored-operating-range',
            min: min.toString(),
            max: max.toString(),
            includeMin: true,
            includeMax: true,
            alternatives,
          },
        ],
      }
      assertDecisionDemandModel(model)
      const id = this.deps.ids.next(),
        rangeBasis = {
          kind: 'scenario_range' as const,
          referenceId: baseline.id,
          referenceHash: baseline.payloadHash,
          sourceRef: `snapshot_reference:stored-operating:${baseline.id}`,
        }
      const policyBody = {
        ...input.scope,
        id,
        syntheticDependency: model.syntheticDependency,
        period: c.period,
        currency: c.currency,
        costScope: 'direct_only' as const,
        baselineAlternativeId: c.baselineAlternativeRevisionId,
        alternativeIds: c.alternativeRevisionIds,
        parameters: [
          {
            id: 'demand',
            label: '월 업무량',
            unit: model.axisUnit,
            reason: '저장 업무량과 명시적으로 고정한 계획 범위입니다.',
            values: { low: min.toString(), base: base.toString(), high: max.toString() },
            validDomain: { min: min.toString(), max: max.toString() },
            basis: rangeBasis,
          },
          {
            id: 'fx',
            label: '고정 환율',
            unit: `${c.currency}/${sourceCurrency}`,
            reason:
              '공개 USD 토큰 단가만 고정 ECB 환율로 KRW에 한 번 환산합니다. 국내 인건비·고정비는 KRW를 유지하며 FX 축은 변경하지 않습니다.',
            values: { low: '1', base: '1', high: '1' },
            validDomain: { min: '1', max: '1' },
            basis: {
              ...rangeBasis,
              referenceId: input.fxRevisionId ?? baseline.id,
              referenceHash: publicInputs.fx?.contentHash ?? baseline.payloadHash,
              sourceRef: `snapshot_reference:${input.fxRevisionId ?? baseline.id}`,
            },
          },
        ],
        scenarios: [
          { id: 'low', selections: { demand: 'low' as const, fx: 'base' as const } },
          { id: 'base', selections: { demand: 'base' as const, fx: 'base' as const } },
          { id: 'high', selections: { demand: 'high' as const, fx: 'base' as const } },
        ],
        couplingRules: [],
        checks: alternatives
          .filter((a) => !a.operating)
          .map((a) => ({
            id: `missing:${a.id}`,
            question: '대안의 고정 운영·수요·자원 모델이 필요합니다.',
            ownerRole: '안건 담당자',
            method: '서버 원천 연결',
            parameterIds: ['demand'],
            mandatory: false,
            category: 'cost_input' as const,
            resolution: 'unconfirmed' as const,
            effort: { days: null, cost: null },
          })),
      }
      const policy: DecisionEstimationPolicy = {
        ...policyBody,
        contentHash: await this.hash(policyBody),
      }
      prepareDecisionEstimation(policy)
      const body = {
        ...input.scope,
        format: 'ai-cost-dashboard/decision-analysis-model' as const,
        version: input.rolePhaseBindings?.length
          ? (3 as const)
          : labor.length
            ? (2 as const)
            : (1 as const),
        id,
        createdAt: context.now.toISOString(),
        createdBy: actor.userId,
        selection: structuredClone(input),
        evaluationFingerprint: evaluation.document.fingerprint,
        sourcePins: pins,
        publicSnapshotHash: publicInputs.snapshotHash,
        publicSources: publicInputs.sources,
        publicConversion: this.publicConversion(publicInputs, c.currency),
        modelPolicy: input.rolePhaseBindings?.length
          ? DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY
          : labor.length
            ? DECISION_ANALYSIS_LABOR_MODEL_POLICY
            : DECISION_ANALYSIS_MODEL_POLICY,
        model,
        policy,
      }
      const manifestHash = await this.hash(decisionAnalysisModelManifest(body)),
        payload = { ...body, sourceManifestHash: manifestHash },
        fixed: DecisionAnalysisModel = { ...payload, payloadHash: await this.hash(payload) }
      await tx.analysisModels.saveFixed(fixed)
      await recordAuditEvent(
        context,
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.analysis_model_fixed',
          targetId: fixed.id,
          afterRevisionId: fixed.id,
          details: {
            dataMode: input.scope.dataMode,
            modelPolicy: fixed.modelPolicy,
            temporalPolicy: input.temporalPolicy,
          },
        },
        tx.audit,
      )
      return this.requireFixedAccess(context, fixed, tx, 'process')
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async requireAccess(
    context: RequestContext,
    input: DecisionAnalysisFixedInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const fixed = await tx.analysisModels?.getByManifestHash(input, input.sourceManifestHash)
    if (
      !fixed ||
      fixed.selection.caseId !== input.caseId ||
      fixed.selection.caseRevisionId !== input.caseRevisionId ||
      fixed.selection.evaluationRunId !== input.evaluationRunId ||
      fixed.evaluationFingerprint !== input.evaluationFingerprint
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return this.requireFixedAccess(context, fixed, tx, purpose)
  }
  async authorizeReplay(
    context: RequestContext,
    input: FixDecisionAnalysisModelInput,
    tx: EnterpriseTransactionalPorts,
  ): Promise<void> {
    const selection = this.selection(input)
    await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    if (!tx.analysisModels) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const fixed = await tx.analysisModels.getByEvaluation(input.scope, input.evaluationRunId)
    if (!fixed) throw new PlatformError('NOT_FOUND')
    if (canonicalJson(fixed.selection) !== canonicalJson(selection))
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    await this.requireFixedAccess(context, fixed, tx, 'process')
  }
  async readFixed(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ): Promise<DecisionAnalysisModel | null> {
    const first = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        input,
        { now: () => context.now.toISOString() },
        tx,
        purpose === 'process' ? 'process' : 'read',
      )
      if (!tx.analysisModels) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const fixed = await tx.analysisModels.getByEvaluation(input.scope, input.evaluationRunId)
      if (!fixed) return null
      if (fixed.selection.caseId !== input.caseId) throw new PlatformError('NOT_FOUND')
      return this.requireFixedAccess(context, fixed, tx, purpose)
    })
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        input,
        { now: () => context.now.toISOString() },
        tx,
        purpose === 'process' ? 'process' : 'read',
      )
      const current = await tx.analysisModels?.getByEvaluation(input.scope, input.evaluationRunId)
      if (!first) {
        if (current) throw new PlatformError('FINGERPRINT_CHANGED')
        return null
      }
      if (!current || current.payloadHash !== first.payloadHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      return this.requireFixedAccess(context, current, tx, purpose)
    })
  }
  async execute(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      evaluationRunId: string
      parameters: DecisionAnalysisParameters
      sourceManifestHash?: string
    },
  ) {
    const fixed = await this.readFixed(context, input, 'process')
    if (!fixed) throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_SENSITIVITY_MODEL_REQUIRED')
    if (input.sourceManifestHash && input.sourceManifestHash !== fixed.sourceManifestHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    this.validateParameters(input.parameters)
    const document = await evaluateDecisionSensitivity(
      fixed.policy,
      new DecisionDemandScenarioEvaluator(fixed.model, this.deps.hasher),
      { points: input.parameters.values, searchResolution: input.parameters.searchResolution! },
      this.deps.hasher,
    )
    await this.deps.unitOfWork.readSnapshot((tx) =>
      this.requireFixedAccess(context, fixed, tx, 'process'),
    )
    return { fixed, document }
  }
}
