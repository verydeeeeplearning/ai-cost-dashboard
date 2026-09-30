import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient, SourceResponse } from '../http/source-http-client'
import { isRecord, resolveDuplicates, type SourceEntry } from '../source-rows'

/** 한 페이지로 된 모델 목록은 커서를 사용하지 않는다. */
export function requireFirstPage(cursor: string | null, name: string): void {
  if (cursor !== null)
    throw new SourceConnectorError(
      'SOURCE_CURSOR_INVALID',
      `${name} 모델 목록은 한 페이지이므로 커서를 사용하지 않는다.`,
      false,
    )
}

/**
 * 모델 목록 JSON을 요청하고, 모델 배열을 꺼낸다. field가 null이면 응답 자체가 배열이고, 아니면 응답 객체의 field
 * 배열이다. 배열이 없으면 구조 변경, 비어 있으면 빈 응답으로 거부한다.
 */
export async function fetchModelList(
  http: SourceHttpClient,
  url: string,
  field: string | null,
  name: string,
): Promise<{ readonly response: SourceResponse; readonly models: readonly unknown[] }> {
  const { response, body } = await http.getJson(url)
  const models = field === null ? body : isRecord(body) ? body[field] : undefined
  if (!Array.isArray(models))
    throw new SourceConnectorError(
      'SOURCE_STRUCTURE_CHANGED',
      `${name} 응답에 모델 목록 배열이 없다.`,
      false,
    )
  if (models.length === 0)
    throw new SourceConnectorError('SOURCE_EMPTY_RESPONSE', `${name} 모델 목록이 비어 있다.`, false)
  return { response, models }
}

/** 모델 목록 1페이지의 결과다. 원문 바이트를 근거로 보관하고, 같은 모델의 중복 항목을 정리한다. */
export function modelListPage(
  response: SourceResponse,
  entries: readonly SourceEntry[],
  skipped: readonly SkippedSourceItem[],
): SourcePage {
  const resolved = resolveDuplicates(entries)
  return {
    evidence: {
      sourceUrl: response.evidenceUrl,
      contentType: 'application/json',
      bytes: response.bytes,
      observedAt: response.observedAt,
      metadata: response.metadata,
    },
    rows: resolved.rows,
    skipped: [...skipped, ...resolved.skipped],
    nextCursor: null,
  }
}
