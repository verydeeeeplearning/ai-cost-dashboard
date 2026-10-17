import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  DecisionFollowupView,
  ReadDecisionFollowupInput,
  ReadSupplyChainFollowupInput,
} from '../dtos/decision-followup'
import type { ReadSupplyChainEvaluation } from './read-supply-chain-evaluation'
import type { ObservationReadPorts } from '../ports/observation-unit-of-work'
import type { DecisionFollowupReadPorts } from '../ports/decision-followup-comparisons'
import type { DecisionReviewDependencies } from './read-decision-review'
import { EnterpriseDecisions } from './decisions'
import { ManageDecisionExecution } from './manage-decision-execution'
import { ManageDecisionWorkItems } from './manage-decision-work-items'
import { ReadDecisionPortfolio } from './read-decision-portfolio'
import type { ManageDecisionFollowupComparison } from './manage-decision-followup-comparison'
import type { ManageDecisionValueAttribution } from './manage-decision-value-attribution'
import { SYNTHETIC_COMPANY_PROFILE_KEY } from '../dtos/synthetic-company-settings'
import type { PrepareSyntheticCompanySettings } from './prepare-synthetic-company-settings'
import { readSyntheticCompanyUsagePlanBasis } from './read-synthetic-company-usage-plan-basis'
import { createSupplyChainFollowup } from '../supply-chain-followup'
import { readRegisteredSupplyChainObservation } from '../read-registered-supply-chain-observation'

type Ports = ObservationReadPorts & { readonly followupComparisons?: DecisionFollowupReadPorts }
const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase()
export class ReadDecisionFollowup {
  constructor(
    private readonly deps: Omit<DecisionReviewDependencies, 'decisions'> & {
      comparisons: Pick<ManageDecisionFollowupComparison, 'readInSnapshot' | 'listInSnapshot'>
      attributions: Pick<ManageDecisionValueAttribution, 'listInSnapshot'>
      settings: Pick<PrepareSyntheticCompanySettings, 'readInSnapshot'>
      supplyChainEvaluations?: Pick<ReadSupplyChainEvaluation, 'readInSnapshot'>
    },
  ) {}
  private async projectSupplyChain(
    c: RequestContext,
    input: ReadSupplyChainFollowupInput,
    tx: Ports,
  ): Promise<DecisionFollowupView> {
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const selection = await tx.evaluations.getDecisionRecord(input.scope, input.decisionRecordId)
    const current = await tx.evaluations.getCurrentDecisionRecord(input.scope, input.caseId)
    if (!selection || !current || !same(current.id, selection.id))
      throw new PlatformError('STALE_REVISION')
    assertSameEnterpriseScope(input.scope, selection)
    assertSameEnterpriseScope(input.scope, current)
    if (
      selection.evaluationContractVersion !== 'token-supply-chain/1' ||
      selection.selectionType !== 'select' ||
      !selection.selectedAlternativeRevisionId ||
      !same(selection.evaluationRunId, input.supplyChainEvaluationId) ||
      !same(selection.selectedAlternativeRevisionId, input.alternativeRevisionId)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const decisions = new EnterpriseDecisions(this.deps)
    const fixedInput = {
      scope: input.scope,
      caseId: input.caseId,
      evaluationRunId: input.supplyChainEvaluationId,
    }
    const fixed = this.deps.supplyChainEvaluations
      ? await this.deps.supplyChainEvaluations.readInSnapshot(c, fixedInput, tx)
      : await decisions.readSupplyChainEvaluationInSnapshot(c, fixedInput, tx)
    assertSameEnterpriseScope(input.scope, fixed)
    if (
      fixed.document.fingerprint !== input.supplyChainFingerprint ||
      !same(fixed.caseRevisionId, selection.caseRevisionId)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const caseRevision = await tx.cases.getRevision(input.scope, selection.caseRevisionId)
    if (!caseRevision || !same(caseRevision.entityId, input.caseId))
      throw new PlatformError('NOT_FOUND')
    assertSameEnterpriseScope(input.scope, caseRevision)
    const plans = await new ManageDecisionExecution({ ...this.deps, decisions }).listInSnapshot(
      c,
      input,
      tx,
    )
    const executionPlans = plans.items.filter((plan) => same(plan.selection.id, selection.id))
    if (!tx.followupComparisons) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const candidates = await this.deps.comparisons.listInSnapshot(
      c,
      input.scope,
      { caseId: input.caseId, decisionRecordId: selection.id },
      tx.followupComparisons,
    )
    const selected = input.comparisonId
      ? await this.deps.comparisons.readInSnapshot(
          c,
          input.scope,
          { caseId: input.caseId, comparisonId: input.comparisonId },
          tx.followupComparisons,
        )
      : null
    for (const { document } of [...candidates.items, ...(selected ? [selected] : [])]) {
      if (
        !same(document.evaluationRunId, fixed.id) ||
        document.evaluationFingerprint !== fixed.document.fingerprint ||
        !same(document.caseRevisionId, selection.caseRevisionId) ||
        !same(document.decisionRecordId, selection.id)
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    const observationPins = new Map(
      (selected ? [selected] : candidates.items).flatMap(({ document }) =>
        document.sourcePins
          .filter((pin) => pin.kind === 'supply_chain_observation')
          .map((pin) => [pin.id, pin] as const),
      ),
    )
    const automatic = observationPins.size === 1 ? [...observationPins.values()][0] : undefined
    const evidenceId = input.observationEvidenceRevisionId ?? automatic?.id
    const hydrated = selected
      ? await tx.followupComparisons.sources.hydrate(c, selected.document.selection, 'read')
      : null
    const observation = evidenceId
      ? await readRegisteredSupplyChainObservation(c, tx, this.deps.hasher, {
          expected: fixed,
          selection,
          plans: executionPlans,
          evidenceRevisionId: evidenceId,
          ...(automatic?.id === evidenceId ? { evidenceHash: automatic.payloadHash } : {}),
          ...(hydrated ? { legacyInput: hydrated.input } : {}),
        })
      : null
    const supplyChain = createSupplyChainFollowup({
      expectedEvaluation: fixed,
      alternativeRevisionId: input.alternativeRevisionId,
      observation,
    })
    const work = await new ManageDecisionWorkItems(this.deps).listInSnapshot(
      c,
      { scope: input.scope, limit: 50 },
      tx,
    )
    const sourceIds = new Set([
      caseRevision.id,
      fixed.id,
      ...executionPlans.flatMap((plan) => [
        plan.revisionId,
        ...plan.observations.map((row) => row.id),
      ]),
      ...candidates.items.map(({ document }) => document.id),
    ])
    const currentRestrictions = [
      ...(selected?.currentRestrictions ?? []),
      ...(observationPins.size > 1 && !input.observationEvidenceRevisionId
        ? ['OBSERVATION_SOURCE_SELECTION_REQUIRED']
        : []),
    ]
    const investments: DecisionFollowupView['investments'][number][] = []
    if (tx.portfolios) {
      const page = await tx.portfolios.listEvaluations(input.scope, {
        portfolioId: null,
        limit: 100,
        cursor: null,
      })
      if (page.nextCursor)
        throw new PlatformError('VALIDATION_REQUIRED', 'RELATED_INVESTMENT_LIST_LIMIT')
      for (const item of page.items) {
        const revision = await tx.portfolios.getRevision(input.scope, item.portfolioRevisionId)
        if (!revision) throw new PlatformError('INTEGRITY_VIOLATION')
        if (
          revision.choices.some(
            (choice) =>
              revision.selectedChoiceIds.some((id) => same(id, choice.id)) &&
              same(choice.caseRevisionId, caseRevision.id) &&
              same(choice.alternativeRevisionId, input.alternativeRevisionId) &&
              same(choice.evaluationRunId, fixed.id) &&
              choice.evaluationFingerprint === fixed.document.fingerprint,
          )
        )
          investments.push(
            await new ReadDecisionPortfolio(this.deps).readInSnapshot(
              c,
              {
                scope: input.scope,
                portfolioId: revision.entityId,
                evaluationId: item.id,
                fingerprint: item.document.fingerprint,
                limit: 1,
              },
              tx,
            ),
          )
      }
    } else currentRestrictions.push('RELATED_INVESTMENTS_UNCONFIRMED')
    const valueAttributions =
      selected && tx.valueAttributions
        ? (
            await this.deps.attributions.listInSnapshot(
              c,
              input.scope,
              { caseId: input.caseId, comparisonId: selected.document.id },
              tx.valueAttributions,
            )
          ).items
        : []
    if (
      valueAttributions.some(
        ({ document }) =>
          !same(document.comparisonId, selected!.document.id) ||
          document.comparisonPayloadHash !== selected!.document.payloadHash,
      )
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    return {
      ...input.scope,
      caseId: input.caseId,
      caseRevision,
      selection,
      evaluationFingerprint: fixed.document.fingerprint,
      syntheticSyncProfileKey: null,
      usagePlanBasis: null,
      investments,
      executionPlans,
      comparisons: {
        selected: selected?.document ?? null,
        candidates: candidates.items.map(({ document }) => ({
          id: document.id,
          payloadHash: document.payloadHash,
          createdAt: document.createdAt,
          syntheticDependency: document.syntheticDependency,
        })),
      },
      currentRestrictions,
      valueAttributions,
      followup: {
        items: work.items.filter(
          (item) =>
            (item.targetRevisionId !== null && sourceIds.has(item.targetRevisionId)) ||
            item.sources.some((source) => sourceIds.has(source.revisionId)),
        ),
        complete: work.coverage.complete && work.nextCursor === null,
      },
      syntheticDependency:
        supplyChain.result.syntheticDependency ||
        executionPlans.some((plan) => plan.syntheticDependency),
      supplyChain,
    }
  }
  private async project(
    c: RequestContext,
    input: ReadDecisionFollowupInput,
    tx: Ports,
  ): Promise<DecisionFollowupView> {
    if ('contractVersion' in input && input.contractVersion === 'token-supply-chain/1')
      return this.projectSupplyChain(c, input, tx)
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    if (!tx.followupComparisons || !tx.valueAttributions)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const selection = await tx.evaluations.getDecisionRecord(input.scope, input.decisionRecordId)
    if (
      !selection ||
      selection.selectionType !== 'select' ||
      !selection.selectedAlternativeRevisionId
    )
      throw new PlatformError('NOT_FOUND')
    const decisions = new EnterpriseDecisions(this.deps)
    const evaluation = await decisions.readDecisionEvaluationInSnapshot(
      c,
      { scope: input.scope, caseId: input.caseId, evaluationRunId: selection.evaluationRunId },
      tx,
    )
    const caseRevision = await tx.cases.getRevision(input.scope, selection.caseRevisionId)
    if (
      !caseRevision ||
      !same(caseRevision.entityId, input.caseId) ||
      !same(evaluation.caseRevisionId, selection.caseRevisionId)
    )
      throw new PlatformError('NOT_FOUND')
    const candidates = await this.deps.comparisons.listInSnapshot(
      c,
      input.scope,
      { caseId: input.caseId, decisionRecordId: input.decisionRecordId },
      tx.followupComparisons,
    )
    const selected = input.comparisonId
      ? await this.deps.comparisons.readInSnapshot(
          c,
          input.scope,
          { caseId: input.caseId, comparisonId: input.comparisonId },
          tx.followupComparisons,
        )
      : null
    for (const { document } of [...candidates.items, ...(selected ? [selected] : [])]) {
      if (
        !same(document.decisionRecordId, selection.id) ||
        !same(document.evaluationRunId, evaluation.id) ||
        document.evaluationFingerprint !== evaluation.document.fingerprint ||
        !same(document.caseRevisionId, caseRevision.id)
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    const plans = await new ManageDecisionExecution({ ...this.deps, decisions }).listInSnapshot(
      c,
      input,
      tx,
    )
    const valueAttributions = selected
      ? (
          await this.deps.attributions.listInSnapshot(
            c,
            input.scope,
            {
              caseId: input.caseId,
              comparisonId: selected.document.id,
            },
            tx.valueAttributions,
          )
        ).items
      : []
    if (
      valueAttributions.some(
        ({ document }) =>
          !same(document.comparisonId, selected!.document.id) ||
          document.comparisonPayloadHash !== selected!.document.payloadHash,
      )
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const executionPlans = plans.items.filter((plan) => same(plan.selection.id, selection.id))
    const investments: DecisionFollowupView['investments'][number][] = []
    const portfolioPage = await tx.portfolios.listEvaluations(input.scope, {
      portfolioId: null,
      limit: 100,
      cursor: null,
    })
    if (portfolioPage.nextCursor)
      throw new PlatformError('VALIDATION_REQUIRED', 'RELATED_INVESTMENT_LIST_LIMIT')
    for (const fixed of portfolioPage.items) {
      const revision = await tx.portfolios.getRevision(input.scope, fixed.portfolioRevisionId)
      if (!revision) throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        !revision.choices.some(
          (choice) =>
            revision.selectedChoiceIds.some((id) => same(id, choice.id)) &&
            same(choice.caseRevisionId, caseRevision.id) &&
            same(choice.alternativeRevisionId, selection.selectedAlternativeRevisionId!) &&
            same(choice.evaluationRunId, evaluation.id) &&
            choice.evaluationFingerprint === evaluation.document.fingerprint,
        )
      )
        continue
      investments.push(
        await new ReadDecisionPortfolio(this.deps).readInSnapshot(
          c,
          {
            scope: input.scope,
            portfolioId: revision.entityId,
            evaluationId: fixed.id,
            fingerprint: fixed.document.fingerprint,
            limit: 1,
          },
          tx,
        ),
      )
    }
    const work = await new ManageDecisionWorkItems(this.deps).listInSnapshot(
      c,
      { scope: input.scope, limit: 50 },
      tx,
    )
    const sourceIds = new Set([
      caseRevision.id,
      evaluation.id,
      ...executionPlans.flatMap((plan) => [
        plan.revisionId,
        ...plan.observations.map((observation) => observation.id),
      ]),
      ...candidates.items.map(({ document }) => document.id),
    ])
    const items = work.items.filter(
      (item) =>
        (item.targetRevisionId !== null && sourceIds.has(item.targetRevisionId)) ||
        item.sources.some((source) => sourceIds.has(source.revisionId)),
    )
    let syntheticSyncProfileKey: string | null = null
    if (
      input.scope.dataMode === 'demo' &&
      this.deps.capabilities.decisions &&
      caseRevision.targets.length === 1 &&
      caseRevision.targets[0]?.type === 'service'
    ) {
      try {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
        })
        const alternative = await tx.cases.getAlternativeRevision(
            input.scope,
            selection.selectedAlternativeRevisionId,
          ),
          head = await tx.cases.getById(input.scope, input.caseId),
          current = await tx.evaluations.getCurrentDecisionRecord(input.scope, input.caseId)
        if (
          alternative?.changeType === 'api' &&
          alternative.caseRevisionId === caseRevision.id &&
          head?.currentRevisionId === caseRevision.id &&
          head.archivedAt === null &&
          current?.id === selection.id
        )
          syntheticSyncProfileKey = SYNTHETIC_COMPANY_PROFILE_KEY
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'FORBIDDEN') throw error
      }
    }
    return {
      ...input.scope,
      caseId: input.caseId,
      caseRevision,
      selection,
      evaluationFingerprint: evaluation.document.fingerprint,
      syntheticSyncProfileKey,
      usagePlanBasis: selected
        ? await readSyntheticCompanyUsagePlanBasis(c, selected.document, tx, this.deps.settings)
        : null,
      investments,
      executionPlans,
      comparisons: {
        selected: selected?.document ?? null,
        candidates: candidates.items.map(({ document }) => ({
          id: document.id,
          payloadHash: document.payloadHash,
          createdAt: document.createdAt,
          syntheticDependency: document.syntheticDependency,
        })),
      },
      currentRestrictions: selected?.currentRestrictions ?? [],
      valueAttributions,
      followup: { items, complete: work.coverage.complete && work.nextCursor === null },
      syntheticDependency:
        input.scope.dataMode === 'demo' ||
        executionPlans.some((plan) => plan.syntheticDependency) ||
        Boolean(selected?.document.syntheticDependency),
    }
  }
  async execute(c: RequestContext, input: ReadDecisionFollowupInput) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId, 'caseId')
    assertEnterpriseUuid(input.decisionRecordId, 'decisionRecordId')
    if (input.comparisonId) assertEnterpriseUuid(input.comparisonId, 'comparisonId')
    if ('contractVersion' in input) {
      if (input.contractVersion !== 'token-supply-chain/1')
        throw new PlatformError('MALFORMED_REQUEST')
      for (const id of [
        input.supplyChainEvaluationId,
        input.alternativeRevisionId,
        ...(input.observationEvidenceRevisionId ? [input.observationEvidenceRevisionId] : []),
      ])
        assertEnterpriseUuid(id)
      if (!/^[a-f0-9]{64}$/.test(input.supplyChainFingerprint))
        throw new PlatformError('MALFORMED_REQUEST')
    }
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.project(c, input, tx))
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.project({ ...c, now: this.deps.requestNow?.() ?? new Date() }, input, tx),
    )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    return second
  }
}
