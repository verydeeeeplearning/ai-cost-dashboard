import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import type { EnterpriseReviewReportRequest } from '@/application/enterprise/ports/enterprise-review-reader'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import type { CreateEnterpriseReviewExportInput } from '@/application/enterprise/use-cases/enterprise-review-exports'
import {
  PlatformApiClient,
  PlatformApiError,
  type PlatformApiClientDependencies,
} from './platform-api-client'
export type ReviewExportCommand = Omit<CreateEnterpriseReviewExportInput, 'scope'>
export interface ReviewExportFile {
  readonly fileName: string
  readonly mimeType: string
  readonly bytes: Uint8Array<ArrayBuffer>
  readonly contentHash: string
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function root(scope: EnterpriseScope) {
  if (!uuid.test(scope.organizationId) || !['demo', 'customer'].includes(scope.dataMode))
    throw new TypeError('고정 출력 조직 경로가 유효하지 않습니다.')
  return `/api/organizations/${scope.organizationId}/enterprise`
}
function id(value: string) {
  if (!uuid.test(value)) throw new TypeError('고정 출력 ID가 유효하지 않습니다.')
  return value
}
function mismatch(): never {
  throw new Error('저장 파일과 receipt 대사에 실패했습니다. 현재 권한으로 다시 조회해 주세요.')
}
/** JSON 계약은 공통 typed DTO를 사용하며 PDF는 문자열로 변환하지 않는다. */
export class EnterpriseReviewExportApiClient {
  private readonly api: PlatformApiClient
  private readonly fetcher: typeof fetch
  constructor(private readonly dependencies: PlatformApiClientDependencies) {
    this.api = new PlatformApiClient(dependencies)
    this.fetcher = dependencies.fetcher ?? fetch
  }
  create(
    scope: EnterpriseScope,
    input: ReviewExportCommand,
    key: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewExportReceipt> {
    return this.api.request(`${root(scope)}/review-exports`, {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...(signal ? { signal } : {}),
    })
  }
  receipt(
    scope: EnterpriseScope,
    exportId: string,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewExportReceipt> {
    return this.api.request(
      `${root(scope)}/review-exports/${id(exportId)}?dataMode=${scope.dataMode}`,
      signal ? { signal } : {},
    )
  }
  report(
    input: EnterpriseReviewReportRequest,
    signal?: AbortSignal,
  ): Promise<EnterpriseReviewReport> {
    const query = new URLSearchParams({
      dataMode: input.scope.dataMode,
      expectedFingerprint: input.expectedFingerprint,
      projection: input.projection,
    })
    if (input.returnPath) query.set('returnPath', input.returnPath)
    if (input.returnFilter) query.set('returnFilter', JSON.stringify(input.returnFilter))
    if (input.returnPeriod) query.set('returnPeriod', JSON.stringify(input.returnPeriod))
    return this.api.request(
      `${root(input.scope)}/reviews/${input.kind}/${id(input.runId)}?${query}`,
      signal ? { signal } : {},
    )
  }
  async download(
    scope: EnterpriseScope,
    receipt: EnterpriseReviewExportReceipt,
    signal?: AbortSignal,
  ): Promise<ReviewExportFile> {
    const path = `${root(scope)}/review-exports/${id(receipt.id)}/download?dataMode=${scope.dataMode}`
    return this.downloadAt(scope, receipt, path, signal)
  }
  /** 공유의 현재 상태를 검사하는 endpoint로만 받으며 직접 receipt 경로로 우회하지 않는다. */
  async downloadShared(
    scope: EnterpriseScope,
    shareId: string,
    receipt: EnterpriseReviewExportReceipt,
    signal?: AbortSignal,
  ): Promise<ReviewExportFile> {
    return this.downloadAt(
      scope,
      receipt,
      `${root(scope)}/review-shares/${id(shareId)}/download?dataMode=${scope.dataMode}`,
      signal,
    )
  }
  private async downloadAt(
    scope: EnterpriseScope,
    receipt: EnterpriseReviewExportReceipt,
    path: string,
    signal?: AbortSignal,
  ): Promise<ReviewExportFile> {
    if (receipt.organizationId !== scope.organizationId || receipt.dataMode !== scope.dataMode)
      throw new TypeError('receipt 조직과 현재 조직이 다릅니다.')
    signal?.throwIfAborted()
    let token = await this.dependencies.getToken(),
      refreshed = false
    if (!token) throw new PlatformApiError(401, { code: 'UNAUTHENTICATED' })
    const fetcher = this.fetcher
    for (;;) {
      signal?.throwIfAborted()
      const response = await fetcher(path, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
        ...(signal ? { signal } : {}),
      })
      signal?.throwIfAborted()
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        if (response.status === 401 && !refreshed) {
          refreshed = true
          token = await this.dependencies.getToken({ skipCache: true })
          if (token) continue
        }
        throw new PlatformApiError(response.status, body)
      }
      const mimeType =
        receipt.artifactFormat === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8'
      const fileName = `enterprise-review-${receipt.id}.${receipt.artifactFormat}`
      if (
        response.headers.get('Content-Type') !== mimeType ||
        response.headers.get('Content-Disposition') !== `attachment; filename="${fileName}"` ||
        response.headers.get('X-Content-Hash') !== receipt.contentHash ||
        response.headers.get('X-Fixed-Fingerprint') !== receipt.fixed.fingerprint ||
        response.headers.get('X-Projection-Hash') !== receipt.projectionHash ||
        response.headers.get('X-Output-Policy') !==
          `${receipt.outputPolicy.version}-${receipt.outputPolicy.projection}`
      )
        mismatch()
      const buffer = await response.arrayBuffer()
      signal?.throwIfAborted()
      const digest = await crypto.subtle.digest('SHA-256', buffer)
      const contentHash = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
      if (contentHash !== receipt.contentHash) mismatch()
      signal?.throwIfAborted()
      return { fileName, mimeType, bytes: new Uint8Array(buffer), contentHash }
    }
  }
}
