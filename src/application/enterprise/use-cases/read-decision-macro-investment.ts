import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import { projectFixedMacroInvestment } from '../project-fixed-macro-investment'
import { Decimal } from '@/domain/value-objects/decimal'
import { unknownCost } from '@/domain/value-objects/cost-value'
import type {
  DecisionMacroInvestmentSelection,
  DecisionMacroInvestmentPreviewDto,
  FixedDecisionMacroPolicy,
} from '../dtos/decision-macro-investment'
import { investmentToJson } from '../dtos/investment-json'
import { requireMacroCashSource } from '../fixed-macro-cash-source'
import { evidenceOrganizationContext } from '../evidence-access'
import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { EnterpriseObservationUnitOfWork } from '../ports/observation-unit-of-work'
import { COMPANY_MACRO_METHOD, type PublicMacroReferencePolicy } from '../public-macro-reference'
import { publicSourceProfileBoundary } from '../public-source-profile-context'
import type { EnterpriseDecisions } from './decisions'
import type { PreparePublicMacroReference } from './prepare-public-macro-reference'

export class ReadDecisionMacroInvestment {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      decisions: EnterpriseDecisions
      source: PreparePublicMacroReference
      reference: PublicMacroReferencePolicy
      hasher: Hasher
      codec: { parse(raw: unknown): FixedDecisionMacroPolicy }
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext) {
    return { ...c, now: this.deps.requestNow?.() ?? new Date() }
  }
  async readInSnapshot(
    c: RequestContext,
    input: DecisionMacroInvestmentSelection & { policyId?: string },
    tx: EnterpriseReadPorts,
  ): Promise<DecisionMacroInvestmentPreviewDto> {
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
    const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      this.fresh(c),
      { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => this.fresh(c).now.toISOString() },
      tx,
      'read',
    )
    if (evaluation.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const revision = await tx.cases.getRevision(scope, evaluation.caseRevisionId),
      current = await tx.cases.getById(scope, input.caseId),
      alternative = await tx.cases.getAlternativeRevision(scope, input.alternativeRevisionId)
    if (
      !revision ||
      !current ||
      current.archivedAt !== null ||
      !alternative ||
      alternative.caseRevisionId !== revision.id
    )
      throw new PlatformError('STALE_REVISION')
    const targets = revision.targets.filter((t) => t.type === 'service')
    if (targets.length !== 1 || targets[0]?.type !== 'service')
      throw new PlatformError('VALIDATION_REQUIRED', 'MACRO_TARGET_AMBIGUOUS')
    const target = targets[0]
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.read',
      references: [],
    })
    const list = await tx.publicSourceProfiles?.listFixed(
      { ...input, serviceId: target.serviceId },
      COMPANY_MACRO_METHOD,
    )
    const publicReference = await this.deps.source.readInSnapshot(this.fresh(c), tx, 'read')
    const context = evidenceOrganizationContext(scope)
    const load = async (id: string) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.read',
        references: [
          { kind: 'organization', organizationId: input.organizationId, dataKind: 'value' },
        ],
      })
      const evidence = await tx.evidence.getEvidence(context, id)
      if (
        !evidence ||
        evidence.method !== COMPANY_MACRO_METHOD ||
        evidence.population !== target.serviceId
      )
        throw new PlatformError('NOT_FOUND')
      const capture = await tx.evidence.getCapture(context, evidence.captureRevisionId)
      await tx.evidence.requireCurrentRights(
        context,
        evidence.sourceRevisionId,
        ['read', 'process'],
        this.fresh(c).now.toISOString(),
      )
      if (!capture || capture.storage.kind !== 'native')
        throw new PlatformError('INTEGRITY_VIOLATION')
      const bytes = await tx.evidence.readCaptureBytes(
        context,
        capture.id,
        this.fresh(c).now.toISOString(),
      )
      if (!bytes) throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
      let raw: unknown
      try {
        raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      const body = this.deps.codec.parse(raw)
      if (
        body.organizationId !== input.organizationId ||
        body.dataMode !== input.dataMode ||
        body.caseId !== input.caseId ||
        body.caseRevisionId !== revision.id ||
        body.alternativeRevisionId !== input.alternativeRevisionId ||
        body.serviceId !== target.serviceId ||
        body.serviceRevisionId !== target.serviceRevisionId ||
        evidence.measurementBoundary !== publicSourceProfileBoundary(body) ||
        canonicalJson(body.input.reviewPeriod) !== canonicalJson(revision.period) ||
        body.input.currency !== revision.currency
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const original = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        this.fresh(c),
        { scope, caseId: input.caseId, evaluationRunId: body.evaluationRunId },
        { now: () => this.fresh(c).now.toISOString() },
        tx,
        'read',
      )
      if (
        original.caseRevisionId !== revision.id ||
        original.document.fingerprint !== body.evaluationFingerprint
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (
        (await this.deps.hasher.sha256Hex(canonicalJson(investmentToJson(body.input)))) !==
        body.cashFlowInputHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.read',
        references: body.dataReferences,
      })
      await requireEvidenceReferenceAccess(
        tx,
        this.fresh(c),
        scope,
        [body.macroEvidence.ref, ...body.input.flows.flatMap((flow) => flow.evidence)],
        evidenceTargets(revision.targets),
        'process',
      )
      await requireMacroCashSource(this.fresh(c), body, tx)
      if (
        !publicReference ||
        body.macroEvidence.ref.revisionId !== publicReference.id ||
        body.macroEvidence.evidenceHash !== publicReference.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { body, evidence }
    }
    const candidates: DecisionMacroInvestmentPreviewDto['candidates'][number][] = []
    for (const candidate of list?.candidates ?? []) {
      const fixed = await load(candidate.id)
      if (fixed.evidence.payloadHash !== candidate.payloadHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      candidates.push({
        id: candidate.id,
        title: fixed.body.adoptionReason,
        policyEvidenceId: candidate.id,
        policyEvidenceHash: candidate.payloadHash,
        cashFlowInputHash: fixed.body.cashFlowInputHash,
        available: true,
        reasonCode: null,
      })
    }
    const selected = input.policyId ? await load(input.policyId) : null
    if (selected && !candidates.some((candidate) => candidate.id === input.policyId)) {
      candidates.push({
        id: selected.evidence.id,
        title: selected.body.adoptionReason,
        policyEvidenceId: selected.evidence.id,
        policyEvidenceHash: selected.evidence.payloadHash,
        cashFlowInputHash: selected.body.cashFlowInputHash,
        available: true,
        reasonCode: null,
      })
    }
    let reasonCode: string | null =
      publicReference === null
        ? 'PUBLIC_MACRO_CAPTURE_NOT_READY'
        : list?.limitReached
          ? 'FIXED_PROFILE_SCAN_LIMIT'
          : selected
            ? 'FIXED_CASH_FLOW_NOT_READY'
            : 'MACRO_POLICY_NOT_SELECTED'
    let npv = tcaCostDto(
      unknownCost(reasonCode ?? 'FIXED_CASH_FLOW_NOT_READY', [
        'fixedCashFlow',
        'adoptedMacroPolicy',
      ]),
    )
    let ready = false
    const fraction = Decimal.parse(this.deps.reference.reportedValue)
      .dividedBy(Decimal.parse('100'))
      .toString()
    if (selected && selected.body.evaluationRunId !== input.evaluationRunId) {
      reasonCode = 'FIXED_CASH_FLOW_EVALUATION_MISMATCH'
    } else if (selected) {
      const projected = projectFixedMacroInvestment(selected.body.input, {
        id: publicReference!.id,
        contentHash: publicReference!.payloadHash,
        sourceRef: this.deps.reference.sourceLocation,
        sourcePeriod: this.deps.reference.sourcePeriod,
        syntheticDependency: false,
        unit: 'fraction',
        purpose: 'discount_rate',
        rate: fraction,
        rateBasis: 'nominal',
        periodUnit: 'year',
        currency: 'KRW',
        adoptionReason: selected.body.adoptionReason,
      })
      npv = projected.npv
      ready = projected.cashFlowReady
      reasonCode = projected.reasonCode
    }
    if (reasonCode && npv.status === 'unknown')
      npv = tcaCostDto(unknownCost(reasonCode, ['fixedCashFlow', 'adoptedMacroPolicy']))
    for (const candidate of candidates) {
      const checked = await load(candidate.id)
      if (checked.evidence.payloadHash !== candidate.policyEvidenceHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    await this.deps.source.readInSnapshot(this.fresh(c), tx, selected ? 'process' : 'read')
    return {
      ...input,
      basis: 'fixed_cash_flow_and_adopted_macro',
      candidates,
      selectedPolicyId: input.policyId ?? null,
      policySourceContext: selected
        ? {
            evaluationRunId: selected.body.evaluationRunId,
            evaluationFingerprint: selected.body.evaluationFingerprint,
            caseRevisionId: selected.body.caseRevisionId,
          }
        : null,
      reference: publicReference
        ? {
            seriesCode: '722Y001',
            itemCode: '0101000',
            frequency: 'daily',
            observationDate: '2024-11-28',
            publicationDate: '2024-11-28',
            sourceUnit: 'annual_percent',
            reportedValue: this.deps.reference.reportedValue,
            adoptedFraction: selected ? fraction : null,
            sourceLocation: this.deps.reference.sourceLocation,
            evidenceId: publicReference.id,
            evidenceHash: publicReference.payloadHash,
            currentRateConfirmed: false,
            companyWaccConfirmed: false,
          }
        : null,
      cashFlowReady: ready,
      npv,
      reasonCode,
      syntheticDependency: input.dataMode === 'demo' || selected !== null,
      financeConfirmed: false,
    }
  }
  async preview(
    c: RequestContext,
    input: DecisionMacroInvestmentSelection & { policyId?: string },
  ) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.readInSnapshot(c, input, tx))
    const last = await this.deps.unitOfWork.readSnapshot((tx) => this.readInSnapshot(c, input, tx))
    if (canonicalJson(first) !== canonicalJson(last)) throw new PlatformError('STALE_REVISION')
    return last
  }
}
