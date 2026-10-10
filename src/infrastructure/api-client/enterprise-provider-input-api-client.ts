import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ProviderOfferings } from '@/application/providers/provider-offerings'
import type {
  ProviderInputConsumers,
  ProviderCostSelection,
} from '@/application/providers/provider-input-consumers'
import type {
  ProviderOfferingFields,
  ProviderPriceFields,
  ProviderFrozenInput,
} from '@/domain/providers/provider-offering'
import type { ProviderApplicationFields } from '@/domain/providers/provider-evidence-applicability'
import type { ProviderInputRef } from '@/domain/providers/provider-input-ref'
import type { ProviderFreezeInput } from '@/application/providers/dtos/provider-offerings'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId } from './enterprise-path'
import { enterpriseServerPath, type EnterpriseWire } from './enterprise-wire'
export type ProviderServerOffering = EnterpriseWire<Awaited<ReturnType<ProviderOfferings['read']>>>
export type ProviderServerOfferingRecord = EnterpriseWire<
  Awaited<ReturnType<ProviderOfferings['create']>>
>
export type ProviderServerOfferings = EnterpriseWire<Awaited<ReturnType<ProviderOfferings['list']>>>
export type ProviderServerPrices = EnterpriseWire<Awaited<ReturnType<ProviderOfferings['prices']>>>
export type ProviderServerFrozen = EnterpriseWire<
  Awaited<ReturnType<ProviderOfferings['readFrozen']>>
>
export type ProviderServerCostPreview = EnterpriseWire<
  Awaited<ReturnType<ProviderInputConsumers['preview']>>
>
export type ProviderServerCostLedger = EnterpriseWire<
  Awaited<ReturnType<ProviderInputConsumers['save']>>
>
export type ProviderServerCommercial = EnterpriseWire<
  Awaited<ReturnType<ProviderInputConsumers['adoptCommercial']>>
>
export type ProviderCostConsumerSelection = Omit<ProviderCostSelection, 'scope'>
type Freeze = Omit<ProviderFreezeInput, 'scope' | 'offeringId' | 'logicalCommandId'>
/** 각 요청에 조직 범위와 고정 참조를 보내며 서버에서 현재 권한을 확인합니다. */
export class EnterpriseProviderInputApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private base(scope: EnterpriseScopeDto) {
    return enterpriseServerPath(scope, 'provider-offerings')
  }
  list(scope: EnterpriseScopeDto, signal?: AbortSignal): Promise<ProviderServerOfferings> {
    return this.api.request(`${this.base(scope)}?dataMode=${scope.dataMode}&limit=100`, { signal })
  }
  read(
    scope: EnterpriseScopeDto,
    offeringId: string,
    revisionId?: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerOffering> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (revisionId) query.set('revisionId', enterpriseId(revisionId))
    return this.api.request(`${this.base(scope)}/${enterpriseId(offeringId)}?${query}`, { signal })
  }
  create(
    scope: EnterpriseScopeDto,
    fields: ProviderOfferingFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerOfferingRecord> {
    return this.api.request(this.base(scope), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...fields },
      idempotencyKey: key,
      signal,
    })
  }
  revise(
    scope: EnterpriseScopeDto,
    view: ProviderServerOffering,
    fields: ProviderOfferingFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerOfferingRecord> {
    return this.api.request(`${this.base(scope)}/${enterpriseId(view.offering.id)}/revisions`, {
      method: 'POST',
      body: {
        dataMode: scope.dataMode,
        ...fields,
        expectedRevisionId: view.revision.id,
        expectedGeneration: view.offering.generation,
      },
      idempotencyKey: key,
      signal,
    })
  }
  prices(
    scope: EnterpriseScopeDto,
    offeringId: string,
    offeringRevisionId: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerPrices> {
    return this.api.request(
      `${this.base(scope)}/${enterpriseId(offeringId)}/prices?${new URLSearchParams({ dataMode: scope.dataMode, offeringRevisionId: enterpriseId(offeringRevisionId) })}`,
      { signal },
    )
  }
  recordPrice(
    scope: EnterpriseScopeDto,
    view: ProviderServerOffering,
    previousPriceRevisionId: string | null,
    fields: ProviderPriceFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerPrices['prices'][number]> {
    return this.api.request(`${this.base(scope)}/${enterpriseId(view.offering.id)}/prices`, {
      method: 'POST',
      body: {
        dataMode: scope.dataMode,
        offeringRevisionId: view.revision.id,
        previousPriceRevisionId,
        ...fields,
      },
      idempotencyKey: key,
      signal,
    })
  }
  application(
    scope: EnterpriseScopeDto,
    view: ProviderServerOffering,
    fields: ProviderApplicationFields,
    key: string,
    signal?: AbortSignal,
  ): Promise<NonNullable<ProviderServerOffering['publicAssessment']>> {
    const previous =
      fields.channel === 'public_assessment' ? view.publicAssessment : view.technicalMeasurement
    return this.api.request(`${this.base(scope)}/${enterpriseId(view.offering.id)}/applications`, {
      method: 'POST',
      body: {
        dataMode: scope.dataMode,
        offeringRevisionId: view.revision.id,
        expectedRevisionId: previous?.id ?? null,
        expectedGeneration: previous?.revisionNo ?? 0,
        ...fields,
      },
      idempotencyKey: key,
      signal,
    })
  }
  freeze(
    scope: EnterpriseScopeDto,
    offeringId: string,
    input: Freeze,
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerFrozen> {
    return this.api.request(`${this.base(scope)}/${enterpriseId(offeringId)}/frozen-inputs`, {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...input },
      idempotencyKey: key,
      signal,
    })
  }
  readFrozen(
    scope: EnterpriseScopeDto,
    offeringId: string,
    inputId: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerFrozen> {
    return this.api.request(
      `${this.base(scope)}/${enterpriseId(offeringId)}/frozen-inputs/${enterpriseId(inputId)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
  previewCost(
    scope: EnterpriseScopeDto,
    input: ProviderCostConsumerSelection,
    signal?: AbortSignal,
  ): Promise<ProviderServerCostPreview> {
    return this.api.request(enterpriseServerPath(scope, 'provider-input-consumers/preview'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...input },
      signal,
    })
  }
  saveCost(
    scope: EnterpriseScopeDto,
    input: ProviderCostConsumerSelection & { readonly previewFingerprint: string },
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerCostLedger> {
    return this.api.request(enterpriseServerPath(scope, 'provider-input-consumers/ledgers'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...input },
      idempotencyKey: key,
      signal,
    })
  }
  adoptCommercial(
    scope: EnterpriseScopeDto,
    input: Omit<Parameters<ProviderInputConsumers['adoptCommercial']>[1], 'scope'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<ProviderServerCommercial> {
    const { entityId, ...body } = input
    return this.api.request(
      enterpriseServerPath(
        scope,
        `provider-input-consumers/commercial-plans/${enterpriseId(entityId)}/revisions`,
      ),
      { method: 'POST', body: { dataMode: scope.dataMode, ...body }, idempotencyKey: key, signal },
    )
  }
}
export function providerInputReference(
  input: ProviderFrozenInput,
  price: ProviderServerPrices['prices'][number],
): ProviderInputRef {
  if (
    input.inputManifest.price.id !== price.id ||
    input.offeringRevisionId !== price.offeringRevisionId
  )
    throw new Error('같은 고정 공급 입력의 가격 개정이 필요합니다.')
  return { inputId: input.id, inputHash: input.payloadHash, priceBasis: price.priceBasis }
}
