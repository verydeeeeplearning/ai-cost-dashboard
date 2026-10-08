import type { EnterprisePostDownload } from './enterprise-tca-api-client'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  EnterpriseInvestments,
  ResourceFields,
  ContractFields,
  PortfolioFields,
} from '@/application/enterprise/use-cases/investments'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId as id } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
export type InvestmentServerView = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['read']>>
>
export type PortfolioServerPreview = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['preview']>>
>
export type PortfolioServerEvaluation = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['freeze']>>
>
export type PortfolioServerSelection = EnterpriseWire<
  Awaited<ReturnType<EnterpriseInvestments['decide']>>
>
const segments = {
  resource: 'resource-pools',
  contract: 'commercial-contracts',
  portfolio: 'portfolios',
} as const
export class EnterpriseInvestmentApiClient {
  constructor(
    private readonly api: PlatformApiClient,
    private readonly postDownload?: EnterprisePostDownload,
  ) {}
  create(
    scope: EnterpriseScopeDto,
    kind: 'resource',
    fields: EnterpriseWire<ResourceFields>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView>
  create(
    scope: EnterpriseScopeDto,
    kind: 'contract',
    fields: EnterpriseWire<ContractFields>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView>
  create(
    scope: EnterpriseScopeDto,
    kind: 'portfolio',
    fields: EnterpriseWire<PortfolioFields>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView>
  create(
    scope: EnterpriseScopeDto,
    kind: keyof typeof segments,
    fields: EnterpriseWire<ResourceFields | ContractFields | PortfolioFields>,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView> {
    return this.api.request(enterpriseServerPath(scope, segments[kind]), {
      method: 'POST',
      body: { dataMode: scope.dataMode, fields },
      idempotencyKey: key,
      signal,
    })
  }
  revise(
    scope: EnterpriseScopeDto,
    kind: keyof typeof segments,
    recordId: string,
    fields: EnterpriseWire<ResourceFields | ContractFields | PortfolioFields>,
    expectedRevisionId: string,
    expectedGeneration: number,
    key: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView> {
    return this.api.request(
      enterpriseServerPath(scope, `${segments[kind]}/${id(recordId)}/revisions`),
      {
        method: 'POST',
        body: {
          dataMode: scope.dataMode,
          fields,
          expectedRevisionId: id(expectedRevisionId),
          expectedGeneration,
        },
        idempotencyKey: key,
        signal,
      },
    )
  }
  read(
    scope: EnterpriseScopeDto,
    kind: keyof typeof segments,
    recordId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<InvestmentServerView> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', id(revisionId))
    return this.api.request(
      `${enterpriseServerPath(scope, `${segments[kind]}/${id(recordId)}`)}?${query}`,
      { signal },
    )
  }
  preview(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<PortfolioServerPreview> {
    return this.api.request(enterpriseServerPath(scope, `portfolios/${id(portfolioId)}/previews`), {
      method: 'POST',
      body: { dataMode: scope.dataMode, revisionId: id(revisionId) },
      signal,
    })
  }
  freeze(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: Omit<Parameters<EnterpriseInvestments['freeze']>[1], 'scope' | 'portfolioId'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<PortfolioServerEvaluation> {
    return this.api.request(
      enterpriseServerPath(scope, `portfolios/${id(portfolioId)}/evaluations`),
      { method: 'POST', body: { ...input, dataMode: scope.dataMode }, idempotencyKey: key, signal },
    )
  }
  select(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    input: Omit<Parameters<EnterpriseInvestments['decide']>[1], 'scope' | 'portfolioId'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<PortfolioServerSelection> {
    return this.api.request(
      enterpriseServerPath(scope, `portfolios/${id(portfolioId)}/decisions`),
      { method: 'POST', body: { ...input, dataMode: scope.dataMode }, idempotencyKey: key, signal },
    )
  }
  readEvaluation(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    runId: string,
    fingerprint: string,
    signal?: AbortSignal,
  ): Promise<PortfolioServerEvaluation> {
    return this.api.request(
      `${enterpriseServerPath(scope, `portfolios/${id(portfolioId)}/evaluations/${id(runId)}`)}?${new URLSearchParams({ dataMode: scope.dataMode, fingerprint })}`,
      { signal },
    )
  }
  exportCsv(
    scope: EnterpriseScopeDto,
    portfolioId: string,
    runId: string,
    fingerprint: string,
    signal?: AbortSignal,
  ) {
    if (!this.postDownload) throw new Error('서버 CSV 다운로드 연결이 필요합니다.')
    return this.postDownload(
      enterpriseServerPath(scope, `portfolios/${id(portfolioId)}/evaluations/${id(runId)}/export`),
      { dataMode: scope.dataMode, fingerprint, format: 'csv' },
      signal,
    )
  }
}

/** strict 새 개정에 서버 metadata를 재전송하지 않는다. */
export function investmentServerDraft(
  view: InvestmentServerView,
): EnterpriseWire<ResourceFields | ContractFields | PortfolioFields> {
  const {
    id,
    entityId,
    organizationId,
    dataMode,
    revisionNo,
    parentRevisionId,
    schemaVersion,
    payloadHash,
    createdAt,
    createdBy,
    ...fields
  } = view.revision
  void [
    id,
    entityId,
    organizationId,
    dataMode,
    revisionNo,
    parentRevisionId,
    schemaVersion,
    payloadHash,
    createdAt,
    createdBy,
  ]
  if ('termination' in fields) {
    return {
      ...fields,
      paymentEvents: fields.paymentEvents.map((event) => {
        const { organizationId, dataMode, originRevision, ...payment } = event
        void [organizationId, dataMode, originRevision]
        return payment
      }),
    }
  }
  return fields
}
