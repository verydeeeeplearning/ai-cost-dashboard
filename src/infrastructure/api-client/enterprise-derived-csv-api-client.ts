import type { ReadCommercialCsvInput } from '@/application/enterprise/use-cases/read-commercial-csv'
import type { ReadFollowupCsvInput } from '@/application/enterprise/use-cases/read-followup-csv'
import type { ReviewExportFile } from './enterprise-review-export-api-client'
import { PlatformApiError, type PlatformApiClientDependencies } from './platform-api-client'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const hash = /^[a-f0-9]{64}$/
export class EnterpriseDerivedCsvApiClient {
  constructor(private readonly dependencies: PlatformApiClientDependencies) {}
  commercial(input: ReadCommercialCsvInput, signal?: AbortSignal): Promise<ReviewExportFile> {
    this.validate(input.scope.organizationId, input.planRevisionId, input.expectedPlanHash)
    if (Boolean(input.revenueRevisionId) !== Boolean(input.expectedRevenueHash))
      throw new TypeError('매출 개정과 해시를 함께 지정해야 합니다.')
    if (input.revenueRevisionId)
      this.validate(input.scope.organizationId, input.revenueRevisionId, input.expectedRevenueHash!)
    const query = new URLSearchParams({
      dataMode: input.scope.dataMode,
      recognitionPolicy: input.recognitionPolicy,
      expectedPlanHash: input.expectedPlanHash,
    })
    if (input.revenueRevisionId) {
      query.set('revenueRevisionId', input.revenueRevisionId)
      query.set('expectedRevenueHash', input.expectedRevenueHash!)
    }
    return this.download(
      `/api/organizations/${input.scope.organizationId}/enterprise/views/commercial-plans/${input.planRevisionId}/csv?${query}`,
      `commercial-${input.planRevisionId}.csv`,
      input.expectedPlanHash,
      signal,
    )
  }
  followup(input: ReadFollowupCsvInput, signal?: AbortSignal): Promise<ReviewExportFile> {
    this.validate(input.scope.organizationId, input.caseId, input.expectedComparisonHash)
    this.validate(input.decisionRecordId, input.comparisonId, input.expectedComparisonHash)
    const query = new URLSearchParams({
      dataMode: input.scope.dataMode,
      decisionRecordId: input.decisionRecordId,
      expectedComparisonHash: input.expectedComparisonHash,
    })
    return this.download(
      `/api/organizations/${input.scope.organizationId}/enterprise/views/decision-cases/${input.caseId}/followup-comparisons/${input.comparisonId}/csv?${query}`,
      `followup-${input.comparisonId}.csv`,
      input.expectedComparisonHash,
      signal,
    )
  }
  private validate(organizationId: string, revisionId: string, payloadHash: string) {
    if (!uuid.test(organizationId) || !uuid.test(revisionId) || !hash.test(payloadHash))
      throw new TypeError('고정 출력 경로와 해시가 유효하지 않습니다.')
  }
  private async download(
    path: string,
    fileName: string,
    fingerprint: string,
    signal?: AbortSignal,
  ): Promise<ReviewExportFile> {
    signal?.throwIfAborted()
    let token = await this.dependencies.getToken(),
      refreshed = false
    if (!token) throw new PlatformApiError(401, { code: 'UNAUTHENTICATED' })
    for (;;) {
      signal?.throwIfAborted()
      const response = await (this.dependencies.fetcher ?? fetch)(path, {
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
      const contentHash = response.headers.get('X-Content-Hash'),
        mimeType = 'text/csv; charset=utf-8'
      if (
        !contentHash ||
        !hash.test(contentHash) ||
        response.headers.get('Content-Type') !== mimeType ||
        response.headers.get('X-Fixed-Fingerprint') !== fingerprint ||
        response.headers.get('X-Output-Policy') !== 'enterprise-review-output/1-full' ||
        response.headers.get('Content-Disposition') !== `attachment; filename="${fileName}"`
      )
        throw new Error('고정 CSV 응답 대사에 실패했습니다.')
      const buffer = await response.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', buffer)
      if (
        Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join(
          '',
        ) !== contentHash
      )
        throw new Error('CSV 내용 해시가 일치하지 않습니다.')
      signal?.throwIfAborted()
      return { fileName, mimeType, bytes: new Uint8Array(buffer), contentHash }
    }
  }
}
