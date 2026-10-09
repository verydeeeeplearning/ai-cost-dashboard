import type { SharedResourceLedgerCommands } from '@/application/tca/shared-resource-ledger-commands'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'

export type SharedResourceLedgerPreview = EnterpriseWire<
  Awaited<ReturnType<SharedResourceLedgerCommands['preview']>>
>
export type SharedResourceLedgerView = EnterpriseWire<
  Awaited<ReturnType<SharedResourceLedgerCommands['read']>>
>
type Selection = Omit<Parameters<SharedResourceLedgerCommands['preview']>[1], 'scope'>
export class EnterpriseSharedResourceLedgerApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  preview(
    scope: EnterpriseScopeDto,
    input: Selection,
    signal?: AbortSignal,
  ): Promise<SharedResourceLedgerPreview> {
    return this.api.request(enterpriseServerPath(scope, 'shared-resource-ledgers/preview'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      signal,
    })
  }
  save(
    scope: EnterpriseScopeDto,
    input: Selection & { readonly previewFingerprint: string },
    key: string,
    signal?: AbortSignal,
  ): Promise<SharedResourceLedgerView> {
    enterpriseId(key)
    return this.api.request(enterpriseServerPath(scope, 'shared-resource-ledgers'), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<SharedResourceLedgerView> {
    return this.api.request(
      `${enterpriseServerPath(scope, 'shared-resource-ledgers')}/${enterpriseId(revisionId)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
}
