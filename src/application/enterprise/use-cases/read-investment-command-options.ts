import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { requireEnterpriseAccess } from '../access'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  InvestmentCommandAction,
  InvestmentCommandOptions,
  InvestmentBudgetTarget,
} from '../dtos/investment-command-options'
import { requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { EnterpriseInvestments } from './investments'
import { ReadDecisionPortfolio } from './read-decision-portfolio'

export interface InvestmentCommandOptionsInput {
  readonly scope: EnterpriseScope
  readonly portfolioId: string
  readonly evaluationId: string
  readonly fingerprint: string
}
const allowed: InvestmentCommandAction = { allowed: true, reasonCode: null }
const denied = (reasonCode: string): InvestmentCommandAction => ({ allowed: false, reasonCode })
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export class ReadInvestmentCommandOptions {
  constructor(
    private readonly deps: ConstructorParameters<typeof EnterpriseInvestments>[0] & {
      readonly requestNow?: () => Date
    },
  ) {}
  private async read(
    context: RequestContext,
    input: InvestmentCommandOptionsInput,
    tx: EnterpriseReadPorts,
  ): Promise<InvestmentCommandOptions> {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const portfolio = await new ReadDecisionPortfolio(this.deps).readInSnapshot(
      context,
      { ...input, limit: 1 },
      tx,
    )
    const evaluation = portfolio.evaluation
    if (!evaluation) throw new PlatformError('NOT_FOUND')
    const permission = (action: PlatformAction): InvestmentCommandAction => {
      try {
        requireEnterpriseAccess(actor, input.scope.organizationId, action)
        return allowed
      } catch (error) {
        if (error instanceof PlatformError && ['FORBIDDEN', 'NOT_FOUND'].includes(error.code))
          return denied(error.code)
        throw error
      }
    }
    const current =
      portfolio.portfolio.identity.archivedAt === null &&
      portfolio.portfolio.identity.currentRevisionId !== null &&
      same(portfolio.portfolio.identity.currentRevisionId, evaluation.portfolioRevisionId) &&
      same(portfolio.portfolio.revision.id, evaluation.portfolioRevisionId)
    const proofs = new Map<string, InvestmentCommandAction>()
    const proof = async (action: PlatformAction, evaluationRunId: string, fingerprint: string) => {
      const key = `${evaluationRunId}:${fingerprint}`
      const cached = proofs.get(key)
      if (cached) return cached
      let result: InvestmentCommandAction = allowed
      try {
        await new EnterpriseInvestments(this.deps).readEvaluationInSnapshot(
          context,
          { scope: input.scope, portfolioId: input.portfolioId, evaluationRunId, fingerprint },
          tx,
          action,
        )
      } catch (error) {
        if (
          error instanceof PlatformError &&
          [
            'FORBIDDEN',
            'NOT_FOUND',
            'VALIDATION_REQUIRED',
            'VALIDATION_BLOCKED',
            'EVIDENCE_ACCESS_REVOKED',
            'COMPARISON_SCOPE_MISMATCH',
            'ENGINE_VERSION_UNAVAILABLE',
            'UNSUPPORTED_SCHEMA_VERSION',
          ].includes(error.code)
        )
          result = denied(error.code)
        else throw error
      }
      proofs.set(key, result)
      return result
    }
    const process = async (action: PlatformAction) => {
      const access = permission(action)
      if (!access.allowed) return access
      if (!this.deps.capabilities.portfolios) return denied('ENGINE_VERSION_UNAVAILABLE')
      if (!current) return denied('STALE_REVISION')
      return proof(action, input.evaluationId, input.fingerprint)
    }
    const select = await process('decision.record')
    const approvalAccess = await process('portfolio.approve')
    const authorization = portfolio.current.authorization
    const links = portfolio.current.budget?.links ?? []
    const active = links.filter((link) => link.status === 'reserved' || link.status === 'linked')
    const selected =
      portfolio.current.matchesSelectedEvaluation &&
      (portfolio.current.decision?.disposition ?? 'selected') === 'selected'
    const result = evaluation.document.result
    const approvalBases = (['cash', 'period_cost', 'commitment'] as const).map((basis) => ({
      basis,
      cost: result.costs[basis],
      ...(!approvalAccess.allowed
        ? approvalAccess
        : !selected
          ? denied('CURRENT_INVESTMENT_SELECTION_REQUIRED')
          : result.status !== 'feasible' || result.costScope !== 'full_tca'
            ? denied('FULL_FEASIBLE_TCA_REQUIRED')
            : result.costs[basis].status !== 'calculated'
              ? denied('CALCULATED_COST_REQUIRED')
              : active.length
                ? denied('ACTIVE_BUDGET_LINKS')
                : allowed),
    }))
    const approve = approvalBases.some((basis) => basis.allowed)
      ? allowed
      : denied(approvalBases[0]!.reasonCode ?? 'CALCULATED_COST_REQUIRED')
    const budgetAccess = !approvalAccess.allowed
      ? approvalAccess
      : !authorization || !portfolio.current.matchesAuthorizedEvaluation
        ? denied('CURRENT_INVESTMENT_AUTHORIZATION_REQUIRED')
        : allowed
    let releaseAccess = !authorization
      ? denied('CURRENT_INVESTMENT_AUTHORIZATION_REQUIRED')
      : permission('portfolio.approve')
    if (releaseAccess.allowed && !this.deps.capabilities.portfolios)
      releaseAccess = denied('ENGINE_VERSION_UNAVAILABLE')
    if (releaseAccess.allowed && authorization && active.length)
      releaseAccess = await proof(
        'portfolio.approve',
        authorization.evaluationRunId,
        authorization.fingerprint,
      )
    const remaining = portfolio.current.budget?.summary.remaining
    const budgetTargets: InvestmentBudgetTarget[] = []
    if (permission('project.read').allowed && tx.budgetLinks.listCurrentProjectBaselines) {
      const sources = await tx.budgetLinks.listCurrentProjectBaselines(input.scope)
      for (const source of sources) {
        const { baseline, mapping } = source
        let reason: string | null = !baseline || !mapping ? 'BASELINE_MAPPING_REQUIRED' : null
        if (
          baseline &&
          mapping &&
          (baseline.status !== 'approved' ||
            !same(baseline.projectId, source.projectId) ||
            !same(mapping.baselineId, source.baselineId))
        )
          reason = 'STALE_REVISION'
        if (
          baseline &&
          mapping &&
          (baseline.amount.currency !== portfolio.portfolio.revision.currency ||
            !sameEnterprisePeriod(baseline.period, portfolio.portfolio.revision.period))
        )
          reason = 'COMPARISON_SCOPE_MISMATCH'
        if (baseline?.amount.isZero() || baseline?.amount.isNegative())
          reason = 'POSITIVE_BASELINE_AMOUNT_REQUIRED'
        let readable = true
        if (mapping) {
          try {
            await requireEvidenceReferenceAccess(
              tx,
              context,
              input.scope,
              mapping.evidence,
              source.evidenceTargets,
              'process',
            )
          } catch (error) {
            if (
              error instanceof PlatformError &&
              [
                'FORBIDDEN',
                'NOT_FOUND',
                'EVIDENCE_ACCESS_REVOKED',
                'VALIDATION_REQUIRED',
                'VALIDATION_BLOCKED',
              ].includes(error.code)
            ) {
              readable = false
              reason = error.code
            } else throw error
          }
        }
        if (!reason && !budgetAccess.allowed) reason = budgetAccess.reasonCode
        if (
          !reason &&
          baseline &&
          authorization &&
          baseline.budgetBasis !== authorization.budgetBasis
        )
          reason = 'COMPARISON_SCOPE_MISMATCH'
        if (
          !reason &&
          baseline &&
          remaining &&
          Decimal.parse(baseline.amount.amount.toString()).compare(
            Decimal.parse(remaining.amount),
          ) > 0 &&
          !active.some(
            (link) =>
              link.status === 'reserved' &&
              link.amount.currency === baseline.amount.currency &&
              link.amount.amount === baseline.amount.amount.toString(),
          )
        )
          reason = 'AUTHORIZATION_REMAINING_INSUFFICIENT'
        if (
          !reason &&
          active.some((link) => link.status === 'linked' && link.baseline?.id === source.baselineId)
        )
          reason = 'BASELINE_ALREADY_LINKED'
        budgetTargets.push({
          projectId: source.projectId,
          projectName: source.projectName,
          baselineId: source.baselineId,
          periodMappingRevisionId: readable ? (mapping?.id ?? null) : null,
          amount:
            readable && baseline
              ? { amount: baseline.amount.amount.toString(), currency: baseline.amount.currency }
              : null,
          period: readable ? (mapping?.period ?? null) : null,
          budgetBasis: readable ? (mapping?.budgetBasis ?? null) : null,
          ...(reason ? denied(reason) : allowed),
        })
      }
    }
    return {
      ...input.scope,
      portfolio,
      approvalBases,
      budgetTargets,
      actions: {
        select,
        approve,
        reserve: !budgetAccess.allowed
          ? budgetAccess
          : remaining && Decimal.parse(remaining.amount).isPositive()
            ? allowed
            : denied('AUTHORIZATION_REMAINING_INSUFFICIENT'),
        link: !budgetAccess.allowed
          ? budgetAccess
          : budgetTargets.some(
                (target) =>
                  target.allowed &&
                  active.some(
                    (link) =>
                      link.status === 'reserved' &&
                      link.amount.amount === target.amount?.amount &&
                      link.amount.currency === target.amount.currency,
                  ),
              )
            ? allowed
            : denied('MATCHING_RESERVED_BUDGET_REQUIRED'),
        release: !releaseAccess.allowed
          ? releaseAccess
          : active.length
            ? allowed
            : denied('ACTIVE_BUDGET_LINK_REQUIRED'),
      },
    }
  }
  async execute(
    context: RequestContext,
    input: InvestmentCommandOptionsInput,
  ): Promise<InvestmentCommandOptions> {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.portfolioId)
    assertEnterpriseUuid(input.evaluationId)
    if (!/^[a-f0-9]{64}$/.test(input.fingerprint)) throw new PlatformError('MALFORMED_REQUEST')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const value = await this.deps.unitOfWork.readSnapshot((tx) => this.read(context, input, tx))
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const fresh = await this.read(
        { ...context, now: this.deps.requestNow?.() ?? context.now },
        input,
        tx,
      )
      if (canonicalJson(value) !== canonicalJson(fresh)) throw new PlatformError('STALE_REVISION')
    })
    return structuredClone(value)
  }
}
