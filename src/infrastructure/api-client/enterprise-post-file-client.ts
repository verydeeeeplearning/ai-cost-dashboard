import type { ExportedFile } from '@/application/ports/result-exporter'
import { PlatformApiError, type PlatformApiClientDependencies } from './platform-api-client'
/** 공통 GET download를 변경하지 않고 POST 파일 응답의 현재 권한·오류를 보존합니다. */
export class EnterprisePostFileClient {
  constructor(private readonly dependencies: PlatformApiClientDependencies) {}
  async download(path: string, body: unknown, signal?: AbortSignal): Promise<ExportedFile> {
    if (
      !/^\/api\/organizations\/[a-f0-9-]+\/enterprise\/(?:tca-evaluations|portfolios)\/[a-f0-9-]+(?:\/evaluations\/[a-f0-9-]+)?\/export$/.test(
        path,
      )
    )
      throw new TypeError('유효한 같은 사이트의 Enterprise 파일 경로가 필요합니다.')
    const fetcher = this.dependencies.fetcher ?? fetch
    let token = await this.dependencies.getToken()
    for (let attempt = 0; attempt < 2; attempt++) {
      signal?.throwIfAborted()
      if (token === null) throw new PlatformApiError(401, { code: 'UNAUTHENTICATED' })
      const response = await fetcher(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        if (response.status === 401 && attempt === 0) {
          token = await this.dependencies.getToken({ skipCache: true })
          continue
        }
        throw new PlatformApiError(response.status, error)
      }
      const fileName = response.headers
        .get('Content-Disposition')
        ?.match(/filename="([^"/\\]+)"/)?.[1]
      if (!fileName || !response.headers.get('Content-Type')?.startsWith('text/csv'))
        throw new Error('서버 CSV 파일 응답을 확인할 수 없습니다.')
      const content = await response.text()
      signal?.throwIfAborted()
      return { fileName, mimeType: response.headers.get('Content-Type')!, content }
    }
    throw new PlatformApiError(401, { code: 'UNAUTHENTICATED' })
  }
}
