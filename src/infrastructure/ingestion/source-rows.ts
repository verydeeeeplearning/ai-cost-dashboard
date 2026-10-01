import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import {
  PRICE_FILE_FIELDS,
  type PriceFileField,
  type SourcePriceRow,
} from '@/application/platform/ports/reference-file-parser'
import type { SkippedSourceItem, SourcePage } from '@/application/platform/ports/source-connector'
import { LosslessNumber, type SourceResponse } from './http/source-http-client'

/** 원문 항목 1개(모델 1개, 가격 항목 1개)에서 만든 행이다. key가 같은 항목은 같은 가격을 가리킨다. */
export interface SourceEntry {
  readonly key: string
  readonly location: string
  readonly rows: readonly Omit<SourcePriceRow, 'rowNumber'>[]
}

/** 지정하지 않은 파일 필드를 빈 문자열로 채운다. */
export function priceRowValues(
  values: Partial<Record<PriceFileField, string>>,
): Record<PriceFileField, string> {
  const row = Object.fromEntries(PRICE_FILE_FIELDS.map((field) => [field, ''])) as Record<
    PriceFileField,
    string
  >
  return { ...row, ...values }
}

/** 원문 값의 문자열 표기다. JSON 숫자는 원래 10진 표기이고, 문자열이 아닌 값은 빈 문자열이다. */
export function sourceText(value: unknown): string {
  if (value instanceof LosslessNumber) return value.raw
  return typeof value === 'string' ? value : ''
}

/** 사양의 원문 숫자는 문자열로 보존하고, 다른 유형도 검증 단계가 누락과 구분하도록 전달한다. */
export function sourceValue(value: unknown): unknown {
  return value instanceof LosslessNumber ? value.raw : (value ?? null)
}

export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const DUPLICATE_ISSUE: CandidateIssue = {
  code: 'SOURCE_DUPLICATE_ROW',
  severity: 'blocking',
  field: 'rate',
}

function signatureOf(entry: SourceEntry): string {
  return JSON.stringify(
    entry.rows.map(({ values, gpusPerUnit, upfrontAmount, market, sourceIssues }) => [
      values,
      gpusPerUnit ?? null,
      upfrontAmount ?? null,
      market ?? null,
      sourceIssues ?? [],
    ]),
  )
}

/**
 * 같은 key의 항목을 정리하고 행 번호를 붙인다. 앞 항목과 내용이 같은 항목은 DUPLICATE_ROW로 제외하고, 내용이 다른
 * 항목은 어느 값이 맞는지 알 수 없으므로 모든 행에 발행을 막는 SOURCE_DUPLICATE_ROW를 기록한다.
 */
export function resolveDuplicates(entries: readonly SourceEntry[]): {
  readonly rows: readonly SourcePriceRow[]
  readonly skipped: readonly SkippedSourceItem[]
} {
  const kept: SourceEntry[] = []
  const skipped: SkippedSourceItem[] = []
  const signatures = new Map<string, Set<string>>()
  for (const entry of entries) {
    const signature = signatureOf(entry)
    const seen = signatures.get(entry.key) ?? new Set<string>()
    if (seen.has(signature)) {
      skipped.push({ location: entry.location, code: 'DUPLICATE_ROW' })
      continue
    }
    seen.add(signature)
    signatures.set(entry.key, seen)
    kept.push(entry)
  }
  let rowNumber = 0
  const rows = kept.flatMap((entry) => {
    const conflicting = (signatures.get(entry.key)?.size ?? 0) > 1
    return entry.rows.map((row) => {
      rowNumber += 1
      return conflicting
        ? { ...row, rowNumber, sourceIssues: [...(row.sourceIssues ?? []), DUPLICATE_ISSUE] }
        : { ...row, rowNumber }
    })
  })
  return { rows, skipped }
}

/** JSON 응답 1페이지의 결과다. 원문 바이트를 근거로 보관하고, 같은 항목의 중복을 정리한다. */
export function jsonSourcePage(
  response: SourceResponse,
  entries: readonly SourceEntry[],
  skipped: readonly SkippedSourceItem[],
  nextCursor: string | null = null,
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
    nextCursor,
  }
}
