import type { BusinessServices } from '@/application/enterprise/use-cases/services'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { ReadPortfolioBudgetState } from '@/application/enterprise/use-cases/read-portfolio-budget-state'
import type { EnterpriseInvestmentComparisons } from '@/application/enterprise/use-cases/investment-comparisons'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'

export type InvestmentBusinessServices = EnterpriseWire<
  Awaited<ReturnType<BusinessServices['list']>>
>
type Input<Name extends keyof EnterpriseInvestments> = EnterpriseInvestments[Name] extends (
  context: never,
  input: infer I,
  ...args: never[]
) => unknown
  ? Omit<I, 'scope' | 'portfolioId'>
  : never
export type InvestmentAllocation = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['reviseAllocation']>>
>
export type InvestmentAllocationFields = EnterpriseWire<
  Parameters<EnterpriseInvestments['reviseAllocation']>[1]['fields']
>
export type InvestmentDependencyPreview = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['previewDependencies']>>
>
export type InvestmentAuthorization = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['authorize']>>
>
export type InvestmentBudget = EnterpriseWire<Awaited<ReturnType<EnterpriseInvestments['budget']>>>
export type InvestmentBaselineMappingFields = EnterpriseWire<
  Parameters<EnterpriseInvestments['reviseBaselineMapping']>[1]['fields']
>
export type InvestmentSavedBaselineMapping = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['reviseBaselineMapping']>>
>
export type InvestmentBudgetState = EnterpriseWire<
  Awaited<ReturnType<ReadPortfolioBudgetState['budgetLinks']>>
>
export type InvestmentComparison = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestmentComparisons['resourceChange']>>
>
export type InvestmentContractTransition = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestmentComparisons['contractTransition']>>
>
export type InvestmentContractPrepayment = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestmentComparisons['contractPrepayment']>>
>
/** 기존 strict leaf의 저장·read·계산 명령을 구별하며 서버 DTO를 그대로 가져온다. */
export class EnterpriseInvestmentWorkflowsApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private post<T>(
    scope: EnterpriseScopeDto,
    path: string,
    input: unknown,
    key?: string,
    signal?: AbortSignal,
  ): Promise<T> {
    return this.api.request(enterpriseServerPath(scope, path), {
      method: 'POST',
      body: { ...(input as object), dataMode: scope.dataMode },
      ...(key ? { idempotencyKey: key } : {}),
      signal,
    })
  }
  async services(
    scope: EnterpriseScopeDto,
    signal?: AbortSignal,
  ): Promise<InvestmentBusinessServices> {
    const items: InvestmentBusinessServices[number][] = []
    let cursor: string | null = null
    const cursors = new Set<string>()
    do {
      const query = new URLSearchParams({ dataMode: scope.dataMode, limit: '99' })
      if (cursor) query.set('cursor', cursor)
      const page = await this.api.request<{
        readonly items: InvestmentBusinessServices
        readonly nextCursor: string | null
      }>(`${enterpriseServerPath(scope, 'services')}?${query}`, { signal })
      items.push(...page.items)
      cursor = page.nextCursor
      if (cursor && cursors.has(cursor)) throw new Error('SERVICE_CURSOR_REPEATED')
      if (cursor) cursors.add(cursor)
    } while (cursor)
    return items
  }
  allocate(
    scope: EnterpriseScopeDto,
    fields: InvestmentAllocationFields,
    current: InvestmentAllocation | null,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentAllocation> {
    return this.post(
      scope,
      current
        ? `resource-allocations/${enterpriseId(current.revision.entityId)}/revisions`
        : 'resource-allocations',
      {
        fields,
        ...(current
          ? {
              expectedRevisionId: current.revision.id,
              expectedGeneration: current.revision.revisionNo,
            }
          : {}),
      },
      key,
      signal,
    )
  }
  async readAllocation(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<InvestmentAllocation> {
    const result = await this.api.request<
      EnterpriseWire<Awaited<ReturnType<EnterpriseInvestments['readResourceRecord']>>>
    >(
      `${enterpriseServerPath(scope, `resource-allocation-revisions/${enterpriseId(revisionId)}`)}?dataMode=${scope.dataMode}`,
      { signal },
    )
    if (!('sourceCostLineId' in result.revision) || !('allocations' in result.result))
      throw new Error('고정 배부 개정이 필요합니다.')
    return { revision: result.revision, result: result.result }
  }
  resourceChange(
    scope: EnterpriseScopeDto,
    input: EnterpriseWire<
      Omit<Parameters<EnterpriseInvestmentComparisons['resourceChange']>[1], 'scope'>
    >,
    signal?: AbortSignal,
  ): Promise<InvestmentComparison> {
    return this.post(scope, 'resource-change-previews', input, undefined, signal)
  }
  contractTransition(
    scope: EnterpriseScopeDto,
    input: EnterpriseWire<
      Omit<Parameters<EnterpriseInvestmentComparisons['contractTransition']>[1], 'scope'>
    >,
    signal?: AbortSignal,
  ): Promise<InvestmentContractTransition> {
    return this.post(scope, 'contract-transition-previews', input, undefined, signal)
  }
  contractPrepayment(
    scope: EnterpriseScopeDto,
    input: EnterpriseWire<
      Omit<Parameters<EnterpriseInvestmentComparisons['contractPrepayment']>[1], 'scope'>
    >,
    signal?: AbortSignal,
  ): Promise<InvestmentContractPrepayment> {
    return this.post(scope, 'contract-prepayment-previews', input, undefined, signal)
  }
  dependencies(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: EnterpriseWire<Input<'previewDependencies'>>,
    signal?: AbortSignal,
  ): Promise<InvestmentDependencyPreview> {
    return this.post(
      scope,
      `portfolios/${enterpriseId(portfolioId)}/dependency-previews`,
      input,
      undefined,
      signal,
    )
  }
  includeDependencies(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: EnterpriseWire<Input<'includeDependencies'>>,
    key: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseWire<Awaited<ReturnType<EnterpriseInvestments['includeDependencies']>>>> {
    return this.post(
      scope,
      `portfolios/${enterpriseId(portfolioId)}/dependency-inclusions`,
      input,
      key,
      signal,
    )
  }
  authorize(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: EnterpriseWire<Input<'authorize'>>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentAuthorization> {
    return this.post(
      scope,
      `portfolios/${enterpriseId(portfolioId)}/authorizations`,
      input,
      key,
      signal,
    )
  }
  budget(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: EnterpriseWire<Input<'budget'>>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentBudget> {
    return this.post(
      scope,
      `portfolios/${enterpriseId(portfolioId)}/budget-links`,
      input,
      key,
      signal,
    )
  }
  currentAuthorization(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    signal?: AbortSignal,
  ): Promise<
    EnterpriseWire<Awaited<ReturnType<ReadPortfolioBudgetState['currentAuthorization']>>>
  > {
    return this.api.request(
      `${enterpriseServerPath(scope, `portfolios/${enterpriseId(portfolioId)}/authorizations`)}?${new URLSearchParams({ dataMode: scope.dataMode })}`,
      { signal },
    )
  }
  budgetLinks(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    signal?: AbortSignal,
  ): Promise<InvestmentBudgetState> {
    return this.api.request(
      `${enterpriseServerPath(scope, `portfolios/${enterpriseId(portfolioId)}/budget-links`)}?${new URLSearchParams({ dataMode: scope.dataMode })}`,
      { signal },
    )
  }
  createBaselineMapping(
    scope: EnterpriseScopeDto,
    fields: InvestmentBaselineMappingFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentSavedBaselineMapping> {
    return this.post(scope, 'baseline-mappings', { fields }, key, signal)
  }
  readBaselineMapping(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseWire<Awaited<ReturnType<EnterpriseInvestments['readBaselineMapping']>>>> {
    return this.api.request(
      `${enterpriseServerPath(scope, `baseline-mapping-revisions/${enterpriseId(revisionId)}`)}?${new URLSearchParams({ dataMode: scope.dataMode })}`,
      { signal },
    )
  }
  currentDecision(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseWire<Awaited<ReturnType<EnterpriseInvestments['readCurrentDecision']>>>> {
    return this.api.request(
      `${enterpriseServerPath(scope, `portfolios/${enterpriseId(portfolioId)}/current-decision`)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
}
