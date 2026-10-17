import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { FixedTransitionContract } from '@/domain/enterprise/contract-transition-timeline'
import { evaluateContractTransitionTimeline } from '@/domain/enterprise/contract-transition-timeline'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { ObservationReadPorts } from '../ports/observation-unit-of-work'
import type {
  DecisionReviewView,
  ReadDecisionReviewInput,
  DecisionReviewAction,
} from '../dtos/decision-review'
import { contractTransitionResultDto } from '../dtos/contract-transition-preview'
import { investmentToJson } from '../dtos/investment-json'
import type { DecisionPortfolioJson } from '../dtos/decision-portfolio'
import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { EnterpriseDecisions } from './decisions'
import { ManageDecisionReview, readDecisionReviewEvaluation } from './manage-decision-review'
import { ReadDecisionPortfolio } from './read-decision-portfolio'
import { ReadDecisionWorkspace } from './read-decision-workspace'
import { ManagePaymentClassification } from './manage-payment-classification'
import { summarizePaymentClassification } from '@/domain/enterprise/payment-classification'

export type DecisionReviewDependencies = ConstructorParameters<typeof ManageDecisionReview>[0]
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const present = <T>(value: T | null | undefined): T => {
  if (value == null) throw new PlatformError('NOT_FOUND')
  return value
}
const json = <T>(value: T) => investmentToJson(value) as DecisionPortfolioJson<T>

export class ReadDecisionReview {
  private readonly decisions: EnterpriseDecisions
  private readonly reviews: ManageDecisionReview
  private readonly portfolios: ReadDecisionPortfolio
  constructor(private readonly deps: Omit<DecisionReviewDependencies, 'decisions'>) {
    this.decisions = new EnterpriseDecisions(deps)
    this.reviews = new ManageDecisionReview({ ...deps, decisions: this.decisions })
    this.portfolios = new ReadDecisionPortfolio(deps)
  }
  private async contracts(
    c: RequestContext,
    input: ReadDecisionReviewInput,
    targets: readonly DecisionTarget[],
    tx: ObservationReadPorts,
  ): Promise<readonly FixedTransitionContract[]> {
    const pins = new Map(
      targets
        .filter((target) => target.type === 'contract')
        .map((target) => [target.contractRevisionId.toLowerCase(), target]),
    )
    const packets: FixedTransitionContract[] = []
    for (const target of pins.values()) {
      const contract = present(
        await tx.commercialContracts.getRevision(input.scope, target.contractRevisionId),
      )
      if (!same(contract.entityId, target.contractId))
        throw new PlatformError('INTEGRITY_VIOLATION')
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'commercial_contract.read',
      })
      await requireEvidenceReferenceAccess(
        tx,
        c,
        input.scope,
        [...contract.evidence, ...contract.paymentEvents.flatMap((event) => event.evidence)],
        evidenceTargets(targets),
        'read',
      )
      const recognition = contract.recognitionPolicyRevisionId
        ? present(
            await tx.contractRecognitionPolicies?.getRevision(
              input.scope,
              contract.recognitionPolicyRevisionId,
            ),
          )
        : null
      packets.push({ contract, recognition })
    }
    return packets
  }
  private async action(
    c: RequestContext,
    input: ReadDecisionReviewInput,
    tx: ObservationReadPorts,
    action: PlatformAction,
    enabled: boolean,
  ): Promise<DecisionReviewAction> {
    if (!enabled || input.scope.dataMode !== 'demo')
      return { allowed: false, reasonCode: 'ENGINE_VERSION_UNAVAILABLE' }
    try {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action,
      })
      await readDecisionReviewEvaluation(this.decisions, c, input, tx, 'process')
      return { allowed: true, reasonCode: null }
    } catch (error) {
      if (
        !(error instanceof PlatformError) ||
        ![
          'FORBIDDEN',
          'EVIDENCE_ACCESS_REVOKED',
          'VALIDATION_BLOCKED',
          'ENGINE_VERSION_UNAVAILABLE',
          'STALE_REVISION',
          'FINGERPRINT_CHANGED',
        ].includes(error.code)
      )
        throw error
      return { allowed: false, reasonCode: error.code }
    }
  }
  private async project(
    c: RequestContext,
    input: ReadDecisionReviewInput,
    tx: ObservationReadPorts,
    reviewRequests: DecisionReviewView['reviewRequests'],
  ): Promise<DecisionReviewView> {
    const evaluation = await readDecisionReviewEvaluation(this.decisions, c, input, tx, 'read')
    if (evaluation.document.fingerprint !== input.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const caseRevision = present(await tx.cases.getRevision(input.scope, evaluation.caseRevisionId))
    const identity = present(await tx.cases.getById(input.scope, input.caseId))
    if (!same(caseRevision.entityId, input.caseId)) throw new PlatformError('NOT_FOUND')
    const alternatives = await tx.cases.listAlternativeRevisions(input.scope, caseRevision.id)
    const currentDecision = await tx.evaluations.getCurrentDecisionRecord(input.scope, input.caseId)
    if (currentDecision)
      await readDecisionReviewEvaluation(
        this.decisions,
        c,
        {
          scope: input.scope,
          caseId: input.caseId,
          evaluationRunId: currentDecision.evaluationRunId,
          ...(currentDecision.evaluationContractVersion
            ? { contractVersion: currentDecision.evaluationContractVersion }
            : {}),
        },
        tx,
        'read',
      )
    const page = await tx.portfolios.listEvaluations(input.scope, {
      portfolioId: null,
      limit: 100,
      cursor: null,
    })
    if (page.nextCursor)
      throw new PlatformError('VALIDATION_REQUIRED', 'RELATED_INVESTMENT_LIST_LIMIT')
    const relatedInvestments: DecisionReviewView['relatedInvestments'][number][] = []
    for (const fixed of page.items) {
      const revision = present(
        await tx.portfolios.getRevision(input.scope, fixed.portfolioRevisionId),
      )
      if (
        !revision.choices.some(
          (choice) =>
            same(choice.caseRevisionId, caseRevision.id) &&
            same(choice.evaluationRunId, evaluation.id) &&
            choice.evaluationFingerprint === input.fingerprint,
        )
      )
        continue
      relatedInvestments.push(
        await this.portfolios.readInSnapshot(
          c,
          {
            scope: input.scope,
            portfolioId: revision.entityId,
            evaluationId: fixed.id,
            fingerprint: fixed.document.fingerprint,
          },
          tx,
        ),
      )
    }
    const packets = new Map<string, readonly FixedTransitionContract[]>()
    for (const alternative of alternatives)
      packets.set(
        alternative.id,
        await this.contracts(
          c,
          input,
          [
            ...alternative.components.flatMap((component) =>
              component.target ? [component.target] : [],
            ),
          ],
          tx,
        ),
      )
    const keep = caseRevision.baselineAlternativeRevisionId
      ? (packets.get(caseRevision.baselineAlternativeRevisionId) ?? [])
      : []
    const sourceLedgers: DecisionReviewView['g06']['sourceLedgers'][number][] = []
    if (evaluation.document.format === 'ai-cost-dashboard/decision-workflow-evaluation')
      for (const pin of evaluation.document.result.inputManifest.tcaInputs) {
        const fixed = present(await tx.tcaEvaluations.getById(input.scope, pin.runId))
        if (fixed.document.fingerprint !== pin.fingerprint)
          throw new PlatformError('FINGERPRINT_CHANGED')
        const ledger = present(
          await tx.costLedgers.getLedgerRevision(
            input.scope,
            fixed.document.inputManifest.ledgerRevisionId,
          ),
        )
        if (ledger.payloadHash !== fixed.document.inputManifest.ledgerHash)
          throw new PlatformError('FINGERPRINT_CHANGED')
        sourceLedgers.push({
          alternativeRevisionId: pin.alternativeRevisionId,
          evaluationRunId: fixed.id,
          ledger: json(ledger),
          recognizedCosts: fixed.document.result,
        })
      }
    const current =
      identity.archivedAt == null && same(identity.currentRevisionId ?? '', caseRevision.id)
    const selection = current
      ? await this.action(c, input, tx, 'decision.record', this.deps.capabilities.decisions)
      : { allowed: false, reasonCode: 'STALE_REVISION' }
    const selectInvestment = current
      ? await this.action(c, input, tx, 'portfolio.write', this.deps.capabilities.portfolios)
      : { allowed: false, reasonCode: 'STALE_REVISION' }
    const approveInvestment = current
      ? await this.action(c, input, tx, 'portfolio.approve', this.deps.capabilities.portfolios)
      : { allowed: false, reasonCode: 'STALE_REVISION' }
    if (selectInvestment.allowed && relatedInvestments.length === 0)
      Object.assign(selectInvestment, {
        allowed: false,
        reasonCode: 'FIXED_INVESTMENT_EVALUATION_REQUIRED',
      })
    if (
      approveInvestment.allowed &&
      !relatedInvestments.some(
        (view) =>
          view.current.matchesSelectedEvaluation &&
          (view.current.decision?.disposition ?? 'selected') === 'selected',
      )
    )
      Object.assign(approveInvestment, {
        allowed: false,
        reasonCode: 'CURRENT_INVESTMENT_SELECTION_REQUIRED',
      })
    if (
      evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation' &&
      approveInvestment.allowed
    ) {
      const selectedInvestment = relatedInvestments.find(
        (view) =>
          view.current.matchesSelectedEvaluation &&
          (view.current.decision?.disposition ?? 'selected') === 'selected',
      )
      const result = selectedInvestment?.evaluation?.document.result
      if (!result || result.status !== 'feasible' || result.costScope !== 'full_tca')
        Object.assign(approveInvestment, {
          allowed: false,
          reasonCode: 'FULL_FEASIBLE_TCA_REQUIRED',
        })
      else if (!Object.values(result.costs).some((cost) => cost.status === 'calculated'))
        Object.assign(approveInvestment, { allowed: false, reasonCode: 'CALCULATED_COST_REQUIRED' })
    }
    const classifications = new ManagePaymentClassification(this.deps)
    const candidates = tx.paymentClassifications
      ? (await classifications.listInSnapshot(c, input, tx)).candidates
      : []
    const selected = input.paymentClassificationId
      ? await classifications.readInSnapshot(
          c,
          { ...input, classificationId: input.paymentClassificationId },
          tx,
        )
      : null
    const cashAlternatives = alternatives.map((alternative) => {
      const change = packets.get(alternative.id) ?? []
      const timeline =
        change.length && keep.length
          ? contractTransitionResultDto(
              evaluateContractTransitionTimeline({
                ...input.scope,
                currency: caseRevision.currency,
                period: caseRevision.period,
                asOf: evaluation.createdAt,
                keep,
                change,
              }),
            )
          : null
      return {
        alternativeRevisionId: alternative.id,
        contracts: json(change.map((packet) => packet.contract)),
        timeline,
        reasonCode: !change.length || !keep.length ? 'FIXED_CONTRACT_SCHEDULE_UNAVAILABLE' : null,
        paymentClassification: json(
          summarizePaymentClassification(
            input.scope,
            caseRevision.period,
            caseRevision.currency,
            change.map((packet) => packet.contract),
            selected,
          ),
        ),
      }
    })
    const chosen =
      currentDecision?.evaluationRunId === evaluation.id &&
      currentDecision.selectionType === 'select'
        ? cashAlternatives.find(
            (alternative) =>
              alternative.alternativeRevisionId === currentDecision.selectedAlternativeRevisionId,
          )
        : undefined
    const unselected = {
      status: 'unknown' as const,
      reasonCode: 'ALTERNATIVE_SELECTION_REQUIRED',
      missingFields: ['selectedAlternativeRevisionId'],
    }
    return {
      ...input.scope,
      workspace: null,
      ...(evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
        ? {
            contractVersion: 'token-supply-chain/1' as const,
            supplyChain: evaluation.document.result,
          }
        : {}),
      caseId: input.caseId,
      caseRevision,
      evaluation,
      alternatives: json(alternatives),
      currentDecision,
      currentDecisionMatchesEvaluation:
        currentDecision !== null && same(currentDecision.evaluationRunId, evaluation.id),
      reviewRequests,
      relatedInvestments,
      g06: {
        basis: 'fixed_contract_payment_events',
        sourceLedgers,
        ...(evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
          ? { sourceLedgerReason: 'TCA_SOURCE_UNCONFIRMED' as const }
          : {}),
        initialExpenditure: chosen?.paymentClassification.initialExpenditure ?? unselected,
        capitalExpenditure: chosen?.paymentClassification.capitalExpenditure ?? unselected,
        paymentClassifications: { selected, candidates },
        alternatives: cashAlternatives,
      },
      actions: {
        recordSelection: selection,
        createReviewRequest: {
          allowed: reviewRequests.canCreate && current,
          reasonCode:
            reviewRequests.canCreate && current
              ? null
              : !current
                ? 'STALE_REVISION'
                : (reviewRequests.canCreateReasonCode ?? 'FORBIDDEN'),
        },
        selectInvestment,
        approveInvestment,
        linkBudget: { allowed: false, reasonCode: 'EXPLICIT_AUTHORIZATION_AND_BASELINE_REQUIRED' },
      },
      syntheticDependency:
        input.scope.dataMode === 'demo' ||
        alternatives.some((alternative) => alternative.syntheticDependency),
    }
  }
  async execute(c: RequestContext, input: ReadDecisionReviewInput): Promise<DecisionReviewView> {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId, 'caseId')
    assertEnterpriseUuid(input.evaluationRunId, 'evaluationRunId')
    if (input.paymentClassificationId)
      assertEnterpriseUuid(input.paymentClassificationId, 'paymentClassificationId')
    if (!/^[a-f0-9]{64}$/.test(input.fingerprint)) throw new PlatformError('MALFORMED_REQUEST')
    const reviews = await this.reviews.list(c, input)
    if (reviews.evaluationFingerprint !== input.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.project(c, input, tx, reviews),
    )
    const freshContext = { ...c, now: this.deps.requestNow?.() ?? new Date() }
    const workspace =
      first.evaluation.document.format === 'ai-cost-dashboard/decision-workflow-evaluation'
        ? await new ReadDecisionWorkspace(this.deps).execute(freshContext, input, {
            now: () => (this.deps.requestNow?.() ?? new Date()).toISOString(),
          })
        : null
    const freshReviews = await this.reviews.list(freshContext, input)
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.project({ ...c, now: this.deps.requestNow?.() ?? new Date() }, input, tx, freshReviews),
    )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    if (workspace && workspace.basis.fingerprint !== input.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return { ...second, workspace }
  }
}
