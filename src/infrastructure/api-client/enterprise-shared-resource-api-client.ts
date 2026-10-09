import type {
  SharedResourceLedgerCommands,
  SharedResourceLedgerSelection,
} from '@/application/tca/shared-resource-ledger-commands'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
export type SharedResourceSelectionFields = Omit<SharedResourceLedgerSelection, 'scope'>
export type SharedResourceNativePreview = EnterpriseWire<
  Awaited<ReturnType<SharedResourceLedgerCommands['preview']>>
>
export type SharedResourceNativeView = EnterpriseWire<
  Awaited<ReturnType<SharedResourceLedgerCommands['read']>>
>
export type SharedResourceNativeSaved = EnterpriseWire<
  Awaited<ReturnType<SharedResourceLedgerCommands['save']>>
>
/** 서버의 확정 typed 계약을 wire로 변환하며 금액·allocation DTO를 복제하지 않는다. */
export class EnterpriseSharedResourceApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  private selection(input: SharedResourceSelectionFields) {
    return {
      allocationRevisionId: enterpriseId(input.allocationRevisionId),
      boundaryRevisionId: enterpriseId(input.boundaryRevisionId),
    }
  }
  preview(
    scope: EnterpriseScopeDto,
    input: SharedResourceSelectionFields,
    signal?: AbortSignal,
  ): Promise<SharedResourceNativePreview> {
    return this.api.request(enterpriseServerPath(scope, 'shared-resource-ledgers/preview'), {
      method: 'POST',
      body: { dataMode: scope.dataMode, ...this.selection(input) },
      signal,
    })
  }
  save(
    scope: EnterpriseScopeDto,
    input: SharedResourceSelectionFields & { readonly previewFingerprint: string },
    key: string,
    signal?: AbortSignal,
  ): Promise<SharedResourceNativeSaved> {
    enterpriseId(key)
    if (!/^[a-f0-9]{64}$/.test(input.previewFingerprint))
      throw new TypeError('고정 미리보기 지문이 필요합니다.')
    return this.api.request(enterpriseServerPath(scope, 'shared-resource-ledgers'), {
      method: 'POST',
      body: {
        dataMode: scope.dataMode,
        ...this.selection(input),
        previewFingerprint: input.previewFingerprint,
      },
      idempotencyKey: key,
      signal,
    })
  }
  read(
    scope: EnterpriseScopeDto,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<SharedResourceNativeView> {
    return this.api.request(
      `${enterpriseServerPath(scope, 'shared-resource-ledgers')}/${enterpriseId(revisionId)}?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
}
