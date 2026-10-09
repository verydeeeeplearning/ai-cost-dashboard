import type {
  BillingLedgerMaterializeInput,
  BillingLedgerMaterializationView,
} from '@/application/enterprise/use-cases/materialize-billing-ledger'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
export type BillingNativeLedgerView = EnterpriseWire<BillingLedgerMaterializationView>
export class EnterpriseBillingLedgerApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private path(scope: EnterpriseScopeDto, leaf: string) {
    if (scope.dataMode !== 'demo')
      throw new TypeError('청구 native 원장은 고정 합성 demo 범위가 필요합니다.')
    return enterpriseServerPath(scope, leaf)
  }
  materialize(
    scope: EnterpriseScopeDto,
    mappingId: string,
    input: BillingLedgerMaterializeInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<BillingNativeLedgerView> {
    const path = this.path(
      scope,
      `billing-scope-mappings/${enterpriseId(mappingId)}/ledger-materializations`,
    )
    enterpriseId(key)
    return this.api.request(path, { method: 'POST', body: input, idempotencyKey: key, signal })
  }
  read(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<BillingNativeLedgerView> {
    return this.api.request(
      `${this.path(scope, `billing-ledger-materializations/${enterpriseId(revisionId)}`)}?dataMode=demo`,
      { signal },
    )
  }
}
