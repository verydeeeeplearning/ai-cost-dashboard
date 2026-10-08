import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReviewShare } from '@/application/enterprise/ports/enterprise-review-share'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { EnterpriseReviewExportApiClient } from './enterprise-review-export-api-client'
import { PlatformApiClient, type PlatformApiClientDependencies } from './platform-api-client'

export interface EnterpriseReviewShareView {
  readonly share: EnterpriseReviewShare
  readonly receipt: EnterpriseReviewExportReceipt | null
}
export interface CreateReviewShareCommand {
  readonly logicalCommandId: string
  readonly exportId: string
  readonly expectedContentHash: string
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function id(value: string) {
  if (!uuid.test(value)) throw new TypeError('공유 참조 ID가 유효하지 않습니다.')
  return value
}
function root(scope: EnterpriseScope) {
  if (!['demo', 'customer'].includes(scope.dataMode))
    throw new TypeError('공유 자료 모드가 유효하지 않습니다.')
  return `/api/organizations/${id(scope.organizationId)}/enterprise/review-shares`
}
/** 참조 URL은 권한을 만들지 않는다. 모든 조회·취소는 기존 현재 인증으로 전송한다. */
export class EnterpriseReviewShareApiClient {
  private readonly api: PlatformApiClient
  private readonly files: EnterpriseReviewExportApiClient
  constructor(dependencies: PlatformApiClientDependencies) {
    this.api = new PlatformApiClient(dependencies)
    this.files = new EnterpriseReviewExportApiClient(dependencies)
  }
  async create(
    scope: EnterpriseScope,
    input: CreateReviewShareCommand,
    key: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewShare> {
    return this.api.request(root(scope), {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...(signal ? { signal } : {}),
    })
  }
  async read(
    scope: EnterpriseScope,
    shareId: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewShareView> {
    return this.api.request(
      `${root(scope)}/${id(shareId)}?dataMode=${scope.dataMode}`,
      signal ? { signal } : {},
    )
  }
  async revoke(
    scope: EnterpriseScope,
    shareId: string,
    logicalCommandId: string,
    key: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewShare> {
    return this.api.request(`${root(scope)}/${id(shareId)}/revoke`, {
      method: 'POST',
      body: { dataMode: scope.dataMode, logicalCommandId },
      idempotencyKey: key,
      ...(signal ? { signal } : {}),
    })
  }
  async download(scope: EnterpriseScope, view: EnterpriseReviewShareView, signal?: AbortSignal) {
    const { share, receipt } = view
    if (share.revokedAt || !receipt) throw new Error('취소된 공유 참조입니다.')
    if (
      share.organizationId !== scope.organizationId ||
      share.dataMode !== scope.dataMode ||
      share.exportId !== receipt.id
    )
      throw new Error('공유 참조와 저장 출력의 범위가 다릅니다.')
    return this.files.downloadShared(scope, share.id, receipt, signal)
  }
}
