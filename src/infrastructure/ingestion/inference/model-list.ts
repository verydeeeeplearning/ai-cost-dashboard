import {
  SourceConnectorError,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient, SourceResponse } from '../http/source-http-client'
import { isRecord, sourceText, sourceValue } from '../source-rows'

/** 등록한 공급업체의 목록에서 가격과 별도로 원문 ID·표기·사양을 발견한다. */
export function modelRowsOf(
  models: readonly unknown[],
  idField: string,
  provider: string,
  channel: string,
  url: string,
): NonNullable<SourcePage['modelRows']> {
  return models.flatMap((model, index) => {
    if (!isRecord(model) || typeof model[idField] !== 'string' || model[idField] === '') return []
    const id = model[idField]
    return [
      {
        providerModelId: id,
        channel,
        region: null,
        location: idField === 'model_name' ? `[${index}]` : `data[${index}]`,
        payload: {
          name: sourceText(model.display_name) || sourceText(model.name) || id,
          provider,
          listingPurpose: 'discovery',
          sourceRef: `${url}#${id}`,
          contextWindow: sourceValue(model.context_length ?? model.context_size),
          maxOutput: sourceValue(model.max_output_tokens ?? model.max_completion_tokens),
          listingModelType: sourceText(model.model_type) || sourceText(model.type) || null,
          listingDeprecated: sourceValue(model.deprecated),
          listingMaxTokens: sourceValue(model.max_tokens),
        },
      },
    ]
  })
}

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
): Promise<{
  readonly response: SourceResponse
  readonly models: readonly unknown[]
  readonly listComplete: boolean
}> {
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
  const total = isRecord(body) ? body.total_count : undefined
  const next = isRecord(body) && isRecord(body.links) ? body.links.next : null
  return {
    response,
    models,
    listComplete:
      (total === undefined || sourceText(total) === String(models.length)) && next == null,
  }
}
