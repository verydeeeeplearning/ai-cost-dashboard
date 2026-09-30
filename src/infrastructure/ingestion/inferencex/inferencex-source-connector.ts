import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceBenchmarkRow,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import {
  INFERENCEX_HARDWARE,
  INFERENCEX_MODELS,
  INFERENCEX_ORIGIN,
  type InferenceXModel,
} from '../source-registry'
import { inferenceXExclusionOf, inferenceXRowOf } from './benchmark-rows'
import { benchmarkRowsSchema } from './inferencex-schema'

export const INFERENCEX_BENCHMARKS_URL = `${INFERENCEX_ORIGIN}/api/v1/benchmarks`
export const INFERENCEX_PARSER_VERSION = 'inferencex-benchmarks/1'

const structureChanged = (message: string) =>
  new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)

/**
 * InferenceX 공개 Data API의 모델별 benchmarks를 읽는다(2C 5-1). 페이지 1개는 등록 모델 1개의 응답이고, 커서는 다음
 * 모델의 순번이다. 응답 원문을 근거로 보관하고, 고정 길이 행만 측정 행으로 옮긴다. 곡선 선택과 후보 작성은 정규화
 * (UC27)가 수행하며, InferenceX 앱·차트 코드는 사용하지 않는다.
 */
export class InferenceXSourceConnector implements SourceConnector {
  readonly parserVersion = INFERENCEX_PARSER_VERSION
  private readonly hardware = new Set(INFERENCEX_HARDWARE)

  constructor(
    private readonly http: SourceHttpClient,
    private readonly models: readonly InferenceXModel[] = INFERENCEX_MODELS,
  ) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const index = cursor === null ? 0 : /^\d{1,3}$/.test(cursor) ? Number(cursor) : -1
    const model = this.models[index]
    if (model === undefined)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        '등록한 모델 범위 밖의 커서다.',
        false,
      )
    const url = new URL(INFERENCEX_BENCHMARKS_URL)
    url.searchParams.set('model', model.name)
    const response = await this.http.get(url.href, 'application/json')
    let body: unknown
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(response.bytes))
    } catch {
      throw structureChanged('InferenceX 응답이 JSON이 아니다.')
    }
    const parsed = benchmarkRowsSchema.safeParse(body)
    if (!parsed.success) throw structureChanged('InferenceX 응답이 등록한 스키마와 다르다.')

    const benchmarkRows: SourceBenchmarkRow[] = []
    const skipped: SkippedSourceItem[] = []
    parsed.data.forEach((raw, position) => {
      const location = `${model.key}[${position}]`
      const reason = inferenceXExclusionOf(raw, model.key, (id) => this.hardware.has(id))
      if (reason !== undefined) {
        skipped.push({ location, code: reason })
        return
      }
      benchmarkRows.push({
        location,
        row: inferenceXRowOf(raw),
        ...(typeof raw.image === 'string' && raw.image.length > 0 ? { image: raw.image } : {}),
      })
    })
    if (parsed.data.length === 0) skipped.push({ location: model.key, code: 'NOT_OFFERED' })
    return {
      evidence: {
        sourceUrl: response.evidenceUrl,
        contentType: 'application/json',
        bytes: response.bytes,
        observedAt: response.observedAt,
        metadata: response.metadata,
      },
      rows: [],
      benchmarkRows,
      skipped,
      nextCursor: index + 1 < this.models.length ? String(index + 1) : null,
    }
  }
}
