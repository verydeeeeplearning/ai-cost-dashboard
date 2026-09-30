import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient, SourceResponse } from '../http/source-http-client'
import { AZURE_RETAIL_PRICES_ORIGIN } from '../source-registry'
import { isRecord } from '../source-rows'

export const AZURE_RETAIL_API_VERSION = '2023-01-01-preview'
export const AZURE_RETAIL_PRICES_PATH = '/api/retail/prices'

/** Azure Retail Prices의 필터 조건으로 첫 페이지 주소를 만든다. */
export function azureRetailUrl(filter: string): string {
  return new URL(
    `${AZURE_RETAIL_PRICES_ORIGIN}${AZURE_RETAIL_PRICES_PATH}?api-version=${AZURE_RETAIL_API_VERSION}&$filter=${encodeURIComponent(filter)}`,
  ).href
}

export function azureStructureError(message: string): SourceConnectorError {
  return new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)
}

/**
 * Azure Retail Prices 1페이지를 읽는다. 커서는 응답이 준 다음 페이지 주소이며, 등록 범위 밖의 주소와 현재 페이지와
 * 같은 주소는 거부한다. 첫 페이지가 비어 있으면 빈 응답으로 거부한다.
 */
export async function fetchAzureRetailPage(
  http: SourceHttpClient,
  cursor: string | null,
  firstPageUrl: string,
  emptyMessage: string,
): Promise<{
  readonly response: SourceResponse
  readonly items: readonly unknown[]
  readonly nextCursor: string | null
}> {
  const url = cursor === null ? firstPageUrl : http.nextPageUrl(cursor)
  if (url === null)
    throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '빈 커서는 사용하지 않는다.', false)
  const { response, body } = await http.getJson(url)
  if (!isRecord(body) || !Array.isArray(body.Items))
    throw azureStructureError('Azure 응답에 가격 항목(Items 배열)이 없다.')
  const link = body.NextPageLink
  if (link !== undefined && link !== null && typeof link !== 'string')
    throw azureStructureError('Azure 응답의 다음 페이지 주소가 문자열이 아니다.')
  if (cursor === null && body.Items.length === 0)
    throw new SourceConnectorError('SOURCE_EMPTY_RESPONSE', emptyMessage, false)
  const nextCursor = http.nextPageUrl(link ?? null)
  if (nextCursor !== null && nextCursor === response.url)
    throw new SourceConnectorError(
      'SOURCE_PAGE_LOOP',
      'Azure 응답의 다음 페이지 주소가 현재 페이지와 같다.',
      false,
    )
  return { response, items: body.Items, nextCursor }
}
