import {
  SourceConnectorError,
  type SourcePageEvidence,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'

/**
 * 공개 가격 페이지의 HTML 원문과 근거다. 근거는 화면에서 실행되지 않도록 text/plain으로 저장한다. HTML이 아닌
 * 응답은 구조 변경으로 거부한다.
 */
export async function fetchHtml(
  http: SourceHttpClient,
  url: string,
): Promise<{ readonly html: string; readonly evidence: SourcePageEvidence }> {
  const response = await http.get(url, 'text/html')
  const type = response.contentType?.split(';')[0]?.trim().toLowerCase() ?? ''
  let html: string
  try {
    html = new TextDecoder('utf-8', { fatal: true }).decode(response.bytes)
  } catch {
    html = ''
  }
  if (type !== 'text/html' || !/<html\b/i.test(html))
    throw htmlStructureChanged('가격 페이지가 HTML이 아니다.')
  return {
    html,
    evidence: {
      sourceUrl: response.evidenceUrl,
      contentType: 'text/plain',
      bytes: response.bytes,
      observedAt: response.observedAt,
      metadata: response.metadata,
    },
  }
}

export function htmlStructureChanged(message: string): SourceConnectorError {
  return new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  trade: '™',
  reg: '®',
}

/** HTML 문자 참조를 글자로 바꾼다. 모르는 이름은 그대로 둔다. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X'))
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
    if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)))
    return ENTITIES[name.toLowerCase()] ?? entity
  })
}

const BLOCK_TAGS =
  /<\/?(p|div|li|tr|td|th|h[1-6]|section|span|table|ul|ol|a|br|button|label)\b[^>]*>/gi

/**
 * HTML을 화면에 보이는 글의 줄 목록으로 바꾼다. 스크립트·스타일·SVG 본문은 지우고, 블록과 칸 요소의 경계를 줄
 * 경계로 사용한다. 빈 줄은 제외한다. 공급업체 파서는 이 줄 목록에서 제목과 가격의 순서를 읽는다.
 */
export function htmlTextLines(html: string): readonly string[] {
  const text = decodeEntities(
    html
      .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(BLOCK_TAGS, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
}

/** HTML 표의 행이다. 칸의 글은 태그를 지우고 공백을 합친 글이다. */
export interface HtmlTableRow {
  readonly cells: readonly string[]
}

/** 문서의 표를 순서대로 읽는다. 행마다 th·td 칸의 글을 반환한다. */
export function htmlTables(html: string): readonly (readonly HtmlTableRow[])[] {
  return [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map(([table]) =>
    [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(([row]) => ({
      cells: [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) =>
        decodeEntities(cell!.replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim(),
      ),
    })),
  )
}

/** '$3.90/GPU-hr', '$ 7.89', '$49.24' 같은 글의 금액이다. 금액이 아니면 null이다. */
export function dollarAmountOf(text: string): string | null {
  return /^(?:from\s+)?\$\s?(\d{1,6}(?:\.\d{1,9})?)\b/i.exec(text.trim())?.[1] ?? null
}
