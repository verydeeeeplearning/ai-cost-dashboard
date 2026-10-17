import type { InvestmentCommandOptions } from '@/application/enterprise/dtos/investment-command-options'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { PortfolioEvaluationSelection } from './decision-portfolio-api-client'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'

export class InvestmentCommandOptionsApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  async read(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    evaluation: PortfolioEvaluationSelection,
    signal?: AbortSignal,
  ): Promise<InvestmentCommandOptions> {
    if (!/^[a-f0-9]{64}$/.test(evaluation.fingerprint))
      throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    const value = await this.api.request<InvestmentCommandOptions>(
      `${enterpriseServerPath(scope, `views/portfolios/${enterpriseId(portfolioId)}/command-options`)}?${new URLSearchParams({ dataMode: scope.dataMode, evaluationId: enterpriseId(evaluation.id), fingerprint: evaluation.fingerprint })}`,
      { signal },
    )
    const view = value?.portfolio
    if (
      value.organizationId !== scope.organizationId ||
      value.dataMode !== scope.dataMode ||
      view?.organizationId !== scope.organizationId ||
      view.dataMode !== scope.dataMode ||
      view.portfolio?.identity.id !== portfolioId ||
      view.portfolio.identity.organizationId !== scope.organizationId ||
      view.portfolio.identity.dataMode !== scope.dataMode ||
      view.evaluation?.id !== evaluation.id ||
      view.evaluation.document.fingerprint !== evaluation.fingerprint ||
      !Array.isArray(value.approvalBases) ||
      !Array.isArray(value.budgetTargets) ||
      !['select', 'approve', 'reserve', 'link', 'release'].every(
        (action) =>
          typeof value.actions?.[action as keyof InvestmentCommandOptions['actions']]?.allowed ===
          'boolean',
      )
    )
      throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    const validMoney = (row: { amount: string; currency: string }) =>
      typeof row?.amount === 'string' &&
      /^-?[0-9]+(?:\.[0-9]+)?$/.test(row.amount) &&
      /^[A-Z]{3}$/.test(row.currency)
    const current = view.current
    if (
      !current ||
      typeof current.matchesSelectedEvaluation !== 'boolean' ||
      typeof current.matchesAuthorizedEvaluation !== 'boolean'
    )
      throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    for (const row of [current.decision, current.authorization]) {
      if (!row) continue
      enterpriseId(row.id)
      if (row.organizationId !== scope.organizationId || row.dataMode !== scope.dataMode)
        throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    }
    if (
      (current.matchesSelectedEvaluation &&
        (current.decision?.evaluationRunId !== evaluation.id ||
          current.decision.fingerprint !== evaluation.fingerprint)) ||
      (current.matchesAuthorizedEvaluation &&
        (current.authorization?.evaluationRunId !== evaluation.id ||
          current.authorization.fingerprint !== evaluation.fingerprint)) ||
      (current.authorization && !validMoney(current.authorization.limit))
    )
      throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    if (current.budget) {
      if (
        !Array.isArray(current.budget.links) ||
        !validMoney(current.budget.summary.remaining) ||
        !validMoney(current.budget.summary.limitUsed)
      )
        throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
      for (const row of current.budget.links) {
        enterpriseId(row.id)
        enterpriseId(row.allocationId)
        if (
          row.organizationId !== scope.organizationId ||
          row.dataMode !== scope.dataMode ||
          row.authorizationId !== current.authorization?.id ||
          !validMoney(row.amount)
        )
          throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
      }
    }
    if (
      value.approvalBases.some(
        (row) =>
          !['cash', 'period_cost', 'commitment'].includes(row.basis) ||
          typeof row.allowed !== 'boolean' ||
          (row.cost.status === 'calculated' && !validMoney(row.cost.value)),
      ) ||
      value.budgetTargets.some(
        (row) =>
          typeof row.projectName !== 'string' ||
          typeof row.allowed !== 'boolean' ||
          (row.amount !== null &&
            (typeof row.amount.amount !== 'string' ||
              !/^[0-9]+(?:\.[0-9]+)?$/.test(row.amount.amount) ||
              !/^[A-Z]{3}$/.test(row.amount.currency))),
      )
    )
      throw new TypeError('INVESTMENT_COMMAND_CONTEXT')
    for (const row of value.budgetTargets) {
      enterpriseId(row.projectId)
      enterpriseId(row.baselineId)
      if (row.periodMappingRevisionId) enterpriseId(row.periodMappingRevisionId)
    }
    return value
  }
}
