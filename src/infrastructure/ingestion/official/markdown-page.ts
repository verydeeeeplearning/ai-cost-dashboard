import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type { SourcePriceRow } from '@/application/platform/ports/reference-file-parser'
import type { PriceMarketInput } from '@/domain/value-objects/vendor-price-key'
import {
  SourceConnectorError,
  type SourcePageEvidence,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { priceRowValues } from '../source-rows'

/** 공식 가격 문서의 Markdown 원문과 근거다. HTML이나 스크립트로 그리는 본문은 구조 변경으로 보류한다. */
export async function fetchMarkdown(
  http: SourceHttpClient,
  url: string,
): Promise<{ readonly text: string; readonly evidence: SourcePageEvidence }> {
  const response = await http.get(url, 'text/markdown, text/plain')
  const type = response.contentType?.split(';')[0]?.trim().toLowerCase() ?? ''
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(response.bytes)
  } catch {
    text = ''
  }
  if ((type !== 'text/markdown' && type !== 'text/plain') || /^\s*<(!doctype|html)/i.test(text))
    throw structureChanged('가격 문서가 Markdown이 아니다. 스크립트로 그리는 본문은 읽지 않는다.')
  return {
    text,
    evidence: {
      sourceUrl: response.evidenceUrl,
      contentType: 'text/plain',
      bytes: response.bytes,
      observedAt: response.observedAt,
      metadata: response.metadata,
    },
  }
}

export function structureChanged(message: string): SourceConnectorError {
  return new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)
}

/** 모델 칸에 허용하는 글자다. 링크와 괄호 설명을 지운 뒤 확인하며, HTML·스크립트 같은 글은 행을 만들지 않는다. */
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}$/

/** 모델 칸의 Markdown 링크를 글로 바꾸고, 괄호 설명과 모델 이름을 나눈다. */
export function modelCellOf(cell: string): { readonly name: string; readonly note: string } | null {
  const plain = cell.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim()
  const match = /^(.*?)\s*(?:\((.*)\))?$/.exec(plain)
  const name = match?.[1]?.trim() ?? ''
  if (!MODEL_NAME.test(name)) return null
  return { name, note: match?.[2]?.trim() ?? '' }
}

/** 공식 문서 행의 공통 값이다. 단위는 100만 토큰이고, 적용일은 문서에 없으므로 비워 둔다. */
export function officialRow(input: {
  readonly provider: string
  readonly model: string
  readonly dimension: string
  readonly rate: string
  readonly sourceRef: string
  readonly location: string
  readonly values?: Readonly<Record<string, string>>
  readonly issues?: readonly CandidateIssue[]
  readonly market?: PriceMarketInput
}): Omit<SourcePriceRow, 'rowNumber'> {
  return {
    location: input.location,
    ...(input.market === undefined ? {} : { market: input.market }),
    ...(input.issues === undefined || input.issues.length === 0
      ? {}
      : { sourceIssues: input.issues }),
    values: priceRowValues({
      provider: input.provider,
      channel: 'native_api',
      modelId: input.model,
      dimension: input.dimension,
      unitQuantity: '1000000',
      rate: input.rate,
      currency: 'USD',
      sourceRef: input.sourceRef,
      ...input.values,
    }),
  }
}

export { UNIT_CHANGED } from '../units/source-units'
export const FOOTNOTE: CandidateIssue = {
  code: 'SOURCE_FOOTNOTE',
  severity: 'warning',
  field: 'rate',
}
