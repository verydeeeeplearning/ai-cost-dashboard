import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import {
  EPOCH_BENCHMARK_DATA_URL,
  EpochBenchmarkConnector,
  EpochRequestError,
  EpochSchemaError,
} from './connector'
import { epochScoresOf } from './build-snapshot'

/** 등록한 Epoch ZIP 원문에서 모델별 지표를 읽는다. 승인 대응은 실행기가 고정 발행에서 연결한다. */
export class EpochPerformanceSourceConnector implements SourceConnector {
  readonly parserVersion = 'epoch-model-performance/1'
  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        'Epoch ZIP에는 다음 페이지가 없다.',
        false,
      )
    const response = await this.http.get(EPOCH_BENCHMARK_DATA_URL, 'application/zip')
    try {
      const data = EpochBenchmarkConnector.parseArchive(
        response.bytes,
        response.evidenceUrl,
        200,
        response.observedAt,
      )
      const names = [
        ...new Set([
          ...data.eci.map((row) => row.model),
          ...data.benchmarks.map((row) => row.model),
        ]),
      ].sort()
      const modelPerformanceRows = names.map((name) => {
        const row = data.eci.find((item) => item.model === name)
        return {
          location: `epoch:${name}`,
          providerModelId: name,
          channel: 'epoch',
          region: null,
          payload: {
            name,
            sourceModel: name,
            organization: row?.organization ?? '',
            accessibility: row?.accessibility ?? '',
            releaseDate: row?.releaseDate ?? null,
            scores: epochScoresOf(name, data),
            sourceKey: 'epoch',
            sourceRows: data.request.rows,
          },
        }
      })
      return {
        evidence: {
          sourceUrl: response.evidenceUrl,
          contentType: 'application/zip',
          bytes: response.bytes,
          observedAt: response.observedAt,
          metadata: response.metadata,
        },
        rows: [],
        modelPerformanceRows,
        modelRows: modelPerformanceRows.map((row) => ({
          ...row,
          payload: {
            name: row.payload.name,
            provider: row.payload.organization,
            releasedAt: row.payload.releaseDate,
            sourceRef: `${EPOCH_BENCHMARK_DATA_URL}#${row.providerModelId}`,
            listingPurpose: 'discovery',
          },
        })),
        skipped: [],
        nextCursor: null,
        listComplete: true,
      }
    } catch (error) {
      if (error instanceof EpochSchemaError || error instanceof EpochRequestError)
        throw new SourceConnectorError(
          'SOURCE_STRUCTURE_CHANGED',
          'Epoch ZIP 또는 CSV의 구조를 확인해야 한다.',
          false,
        )
      throw error
    }
  }
}
