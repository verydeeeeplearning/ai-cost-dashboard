import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { decisionPortfolioComparisonReason } from '../mappers/decision-portfolio-comparison'
import { summarizeResourceUsage } from '@/domain/enterprise/resource-pool'
import { summarizeBudgetCommitments } from '@/domain/enterprise/budget-commitment-link'
import type { StoredPortfolioEvaluation } from '../ports/portfolio-repository'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  DecisionPortfolioView,
  DecisionPortfolioEvaluationView,
  DecisionPortfolioJson,
} from '../dtos/decision-portfolio'
import { investmentToJson } from '../dtos/investment-json'
import { EnterpriseInvestments } from './investments'
import { requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { projectPortfolioChoiceDisplays } from '../mappers/portfolio-choice-display'

export interface ReadDecisionPortfolioInput {
  readonly scope: EnterpriseScope
  readonly portfolioId: string
  readonly evaluationId?: string
  readonly fingerprint?: string
  readonly comparisonEvaluationId?: string
  readonly comparisonFingerprint?: string
  readonly limit?: number
  readonly cursor?: string | null
}
const present = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const json = <T>(value: T): DecisionPortfolioJson<T> =>
  investmentToJson(value) as DecisionPortfolioJson<T>

/** 저장 평가를 선택하여 투영합니다. 금액 재계산·최신 평가 자동 선택·쓰기 포트 호출은 없습니다. */
export class ReadDecisionPortfolio {
  private readonly investments: EnterpriseInvestments
  constructor(
    private readonly deps: ConstructorParameters<typeof EnterpriseInvestments>[0] & {
      readonly requestNow?: () => Date
    },
  ) {
    this.investments = new EnterpriseInvestments(deps)
  }
  private async evaluation(
    context: RequestContext,
    input: ReadDecisionPortfolioInput,
    fixed: StoredPortfolioEvaluation,
    revision: PortfolioRevision,
    tx: EnterpriseReadPorts,
  ): Promise<DecisionPortfolioEvaluationView> {
    const manifest = fixed.document.result.inputManifest
    if (
      !same(manifest.portfolioRevisionId, revision.id) ||
      manifest.portfolioPayloadHash !== revision.payloadHash
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const resources = []
    const usages = []
    const usageSources = []
    for (const pin of manifest.usageRevisions) {
      const usage = present(await tx.resources.getUsageRevision(input.scope, pin.id))
      if (usage.payloadHash !== pin.payloadHash) throw new PlatformError('FINGERPRINT_CHANGED')
      usages.push(usage)
      usageSources.push(
        present(await tx.resources.getUsageSource(input.scope, usage.sourceUsageId)),
      )
    }
    for (const pin of manifest.resourceRevisions) {
      const pool = present(await tx.resources.getRevision(input.scope, pin.id))
      if (pool.payloadHash !== pin.payloadHash) throw new PlatformError('FINGERPRINT_CHANGED')
      resources.push({
        revision: json(pool),
        summary: json(
          summarizeResourceUsage(
            pool,
            usages.filter((usage) => same(usage.poolRevisionId, pool.id)),
          ),
        ),
      })
    }
    const selected = new Set(revision.selectedChoiceIds.map((id) => id.toLowerCase()))
    const choices = await projectPortfolioChoiceDisplays(input.scope, revision.choices, tx)
    const byChoice = new Map(choices.map((choice) => [choice.choiceId.toLowerCase(), choice]))
    return {
      id: fixed.id,
      portfolioRevisionId: fixed.portfolioRevisionId,
      createdAt: fixed.createdAt,
      document: fixed.document,
      display: this.display(revision),
      choices: revision.choices.map((choice) => {
        const value = byChoice.get(choice.id.toLowerCase())
        if (!value) throw new PlatformError('INTEGRITY_VIOLATION')
        return {
          ...choice,
          selected: selected.has(choice.id.toLowerCase()),
          display: {
            caseId: value.caseId,
            caseName: value.frozenCaseName,
            alternativeName: value.frozenAlternativeName,
          },
        }
      }),
      g08: {
        period: manifest.period,
        currency: manifest.currency,
        costs: fixed.document.result.costs,
        constraints: fixed.document.result.constraints,
        humanMinutesByRole: fixed.document.result.humanMinutesByRole,
      },
      g09: {
        resources,
        usages: json(usages),
        usageSources: json(usageSources),
        technicalSloValidated: false,
      },
    }
  }
  private display(revision: PortfolioRevision) {
    return {
      portfolioName: revision.name,
      portfolioRevisionNo: revision.revisionNo,
      period: revision.period,
      currency: revision.currency,
      selectedChoiceCount: revision.selectedChoiceIds.length,
    }
  }
  async readInSnapshot(
    context: RequestContext,
    input: ReadDecisionPortfolioInput,
    tx: EnterpriseReadPorts,
  ): Promise<DecisionPortfolioView> {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const identity = present(await tx.portfolios.getById(input.scope, input.portfolioId))
    const revision = await this.investments.readPortfolioInSnapshot(
      context,
      {
        scope: input.scope,
        portfolioId: identity.id,
        revisionId: present(identity.currentRevisionId),
      },
      tx,
    )
    const readRevisions = new Map<string, PortfolioRevision>([
      [revision.id.toLowerCase(), revision],
    ])
    const readEvaluations = new Map<string, StoredPortfolioEvaluation>()
    const fixed = async (id: string, fingerprint: string) => {
      const key = `${id.toLowerCase()}:${fingerprint}`
      const cached = readEvaluations.get(key)
      if (cached) return cached
      const record = await this.investments.readEvaluationInSnapshot(
        context,
        { scope: input.scope, portfolioId: identity.id, evaluationRunId: id, fingerprint },
        tx,
      )
      readEvaluations.set(key, record)
      return record
    }
    const page = await tx.portfolios.listEvaluations(input.scope, {
      portfolioId: identity.id,
      limit: input.limit ?? 25,
      cursor: input.cursor ?? null,
    })
    const displays = new Map<string, ReturnType<ReadDecisionPortfolio['display']>>()
    for (const item of page.items) {
      const record = await fixed(item.id, item.document.fingerprint)
      let frozenRevision = readRevisions.get(record.portfolioRevisionId.toLowerCase())
      if (!frozenRevision) {
        frozenRevision = await this.investments.readPortfolioInSnapshot(
          context,
          { scope: input.scope, portfolioId: identity.id, revisionId: record.portfolioRevisionId },
          tx,
        )
        readRevisions.set(record.portfolioRevisionId.toLowerCase(), frozenRevision)
      }
      displays.set(item.id.toLowerCase(), this.display(frozenRevision))
    }
    const load = async (id: string, fingerprint: string) => {
      const record = await fixed(id, fingerprint)
      let selectedRevision = readRevisions.get(record.portfolioRevisionId.toLowerCase())
      if (!selectedRevision) {
        selectedRevision = await this.investments.readPortfolioInSnapshot(
          context,
          { scope: input.scope, portfolioId: identity.id, revisionId: record.portfolioRevisionId },
          tx,
        )
        readRevisions.set(record.portfolioRevisionId.toLowerCase(), selectedRevision)
      }
      return this.evaluation(context, input, record, selectedRevision, tx)
    }
    const evaluation = input.evaluationId
      ? await load(input.evaluationId, input.fingerprint!)
      : null
    const other = input.comparisonEvaluationId
      ? await load(input.comparisonEvaluationId, input.comparisonFingerprint!)
      : null
    const decision = await tx.portfolios.getCurrentDecision(input.scope, identity.id)
    const authorization = await tx.portfolios.getCurrentAuthorization(input.scope, identity.id)
    for (const ref of [decision, authorization])
      if (ref) await fixed(ref.evaluationRunId, ref.fingerprint)
    let budget: DecisionPortfolioView['current']['budget'] = null
    if (authorization) {
      const links = await tx.budgetLinks.listAuthorizationLinks(input.scope, authorization.id)
      const payments = await tx.budgetLinks.listAllocationPayments(input.scope, authorization.id)
      if (links.some((link) => link.baseline !== null) || payments.length)
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
          references: [
            {
              kind: 'organization',
              organizationId: input.scope.organizationId,
              dataKind: 'project',
            },
            ...(payments.length
              ? [
                  {
                    kind: 'organization' as const,
                    organizationId: input.scope.organizationId,
                    dataKind: 'commercial_contract' as const,
                  },
                ]
              : []),
          ],
        })
      for (const link of links) {
        if (link.baselineMappingRevisionId) {
          const mapping = present(
            await tx.baselineMappings.getMappingRevision(
              input.scope,
              link.baselineMappingRevisionId,
            ),
          )
          await requireEvidenceReferenceAccess(
            tx,
            context,
            input.scope,
            mapping.evidence,
            link.baselineMappingEvidenceTargets.map((row) => row.target),
            'read',
          )
        }
      }
      for (const payment of payments) {
        const origin = payment.event.originRevision
        const contract = present(
          await tx.commercialContracts.getRevision(input.scope, origin.revisionId),
        )
        if (!same(contract.entityId, origin.entityId))
          throw new PlatformError('INTEGRITY_VIOLATION')
        await requireEvidenceReferenceAccess(
          tx,
          context,
          input.scope,
          [...contract.evidence, ...payment.event.evidence],
          [{ type: 'commercial_contract', entityId: contract.entityId, revisionId: contract.id }],
          'read',
        )
      }
      budget = {
        links: json(links),
        summary: json(summarizeBudgetCommitments(authorization, links, payments)),
      }
    }
    const reason =
      !other || !evaluation
        ? null
        : decisionPortfolioComparisonReason(
            { ...evaluation.g08, costScope: evaluation.document.result.costScope },
            { ...other.g08, costScope: other.document.result.costScope },
          )
    return {
      ...input.scope,
      portfolio: { identity, revision: json(revision) },
      evaluations: {
        items: page.items.map(({ id, portfolioRevisionId, createdAt, document }) => {
          const display = displays.get(id.toLowerCase())
          if (!display) throw new PlatformError('INTEGRITY_VIOLATION')
          return { id, portfolioRevisionId, createdAt, document, display }
        }),
        nextCursor: page.nextCursor,
      },
      evaluation,
      comparison: other
        ? { status: reason ? 'limited' : 'comparable', reasonCode: reason, evaluation: other }
        : null,
      current: {
        decision,
        authorization: json(authorization),
        budget,
        matchesSelectedEvaluation:
          !!evaluation &&
          !!decision &&
          same(evaluation.id, decision.evaluationRunId) &&
          evaluation.document.fingerprint === decision.fingerprint,
        matchesAuthorizedEvaluation:
          !!evaluation &&
          !!authorization &&
          same(evaluation.id, authorization.evaluationRunId) &&
          evaluation.document.fingerprint === authorization.fingerprint,
      },
      claimEligibility: { optimal: false, realizedRoi: false, technicalSloValidated: false },
    }
  }
  async execute(
    context: RequestContext,
    input: ReadDecisionPortfolioInput,
  ): Promise<DecisionPortfolioView> {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.portfolioId, 'portfolioId')
    for (const [id, fingerprint] of [
      [input.evaluationId, input.fingerprint],
      [input.comparisonEvaluationId, input.comparisonFingerprint],
    ]) {
      if (
        (id === undefined) !== (fingerprint === undefined) ||
        (fingerprint !== undefined && !/^[a-f0-9]{64}$/.test(fingerprint))
      )
        throw new PlatformError('MALFORMED_REQUEST')
      if (id) assertEnterpriseUuid(id, 'evaluationId')
    }
    if (input.comparisonEvaluationId && !input.evaluationId)
      throw new PlatformError('MALFORMED_REQUEST')
    if (
      input.limit !== undefined &&
      (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const view = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.readInSnapshot(context, input, tx),
    )
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const freshContext = { ...context, now: this.deps.requestNow?.() ?? new Date() }
      const fresh = await this.readInSnapshot(freshContext, input, tx)
      if (canonicalJson(view) !== canonicalJson(fresh)) throw new PlatformError('STALE_REVISION')
    })
    return structuredClone(view)
  }
}
