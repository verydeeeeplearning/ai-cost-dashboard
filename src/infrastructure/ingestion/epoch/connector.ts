import { createHash } from 'node:crypto'
import { z } from 'zod'
import { parseCsvRecords } from './csv'
import {
  benchmarkRowSchema,
  eciRowSchema,
  type EpochBenchmarkRow,
  type EpochEciRow,
} from './epoch-schema'
import { readZipEntries, ZipFormatError } from './zip-reader'
import {
  EPOCH_ZIP_EVIDENCE_URL,
  MAX_SOURCE_EVIDENCE_BYTES,
} from '@/domain/platform/catalog/source-evidence'

export type { EpochBenchmarkRow, EpochEciRow }

/** Epoch AI 벤치마크 자료의 압축 파일 주소다. 인증이 없고, 자료는 CC BY 4.0으로 제공된다. */
export const EPOCH_BENCHMARK_DATA_URL = EPOCH_ZIP_EVIDENCE_URL
/** 요청에 보내는 도구 식별 문자열이다. 브라우저 번들 검사는 이 문자열로 조회 코드가 번들에 없는지 확인한다. */
export const EPOCH_USER_AGENT = 'ai-cost-dashboard-model-snapshot/1'
/** 원문 근거의 보관 한도와 같은 압축 파일 크기 한도(5MiB)다. */
export const MAX_ARCHIVE_BYTES = MAX_SOURCE_EVIDENCE_BYTES
const ECI_ENTRY = 'epoch_capabilities_index/eci_scores.csv'
const BENCHMARK_ENTRY = 'epoch_capabilities_index/processed_data_for_eci.csv'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface EpochConnectorOptions {
  readonly fetch?: FetchLike
  readonly url?: string
  readonly now?: () => Date
  readonly maxArchiveBytes?: number
}

/** 조회 기록이다. 스냅숏의 출처 필드에 그대로 보관한다. rows는 CSV별 자료 행 수다. */
export interface EpochRequestRecord {
  readonly url: string
  readonly status: number
  readonly bytes: number
  readonly retrievedAt: string
  readonly sha256: string
  readonly rows: { readonly eci: number; readonly benchmarks: number }
}

export interface EpochBenchmarkData {
  readonly archive: Uint8Array
  readonly eci: readonly EpochEciRow[]
  readonly benchmarks: readonly EpochBenchmarkRow[]
  readonly request: EpochRequestRecord
}

/** 요청이 실패했거나 응답을 해석할 수 없음을 나타낸다. status는 HTTP 오류 응답에만 있다. */
export class EpochRequestError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'EpochRequestError'
  }
}

export interface SchemaIssue {
  readonly path: string
  readonly message: string
}

/** CSV가 스키마를 위반했음을 나타낸다. path는 '파일.행 번호.열 이름' 형식이다. */
export class EpochSchemaError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly issues: readonly SchemaIssue[],
  ) {
    super(message)
    this.name = 'EpochSchemaError'
  }
}

/**
 * Epoch AI 벤치마크 자료를 내려받는 Node 전용 어댑터다. 압축 파일에서 ECI 표와 벤치마크 표만 읽고, 행을 스키마로
 * 검증한다. 요청은 1회이며 재시도하지 않는다. 관리자가 로컬 도구로 실행하므로, 실패하면 다시 실행한다.
 */
export class EpochBenchmarkConnector {
  private readonly fetch: FetchLike
  private readonly url: string
  private readonly now: () => Date
  private readonly maxArchiveBytes: number

  constructor(options: EpochConnectorOptions = {}) {
    this.fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init))
    this.url = options.url ?? EPOCH_BENCHMARK_DATA_URL
    this.now = options.now ?? (() => new Date())
    this.maxArchiveBytes = Math.min(options.maxArchiveBytes ?? MAX_ARCHIVE_BYTES, MAX_ARCHIVE_BYTES)
  }

  async getBenchmarkData(): Promise<EpochBenchmarkData> {
    const { status, archive } = await this.download()
    return EpochBenchmarkConnector.parseArchive(archive, this.url, status, this.now())
  }

  /** CLI와 등록 출처 수집에서 같은 ZIP·CSV 검증을 사용한다. */
  static parseArchive(
    archive: Uint8Array,
    url: string,
    status: number,
    observedAt: Date,
  ): EpochBenchmarkData {
    if (archive.byteLength > MAX_ARCHIVE_BYTES)
      throw new EpochRequestError('원문 보관 한도를 초과했다.', url)
    let entries: ReadonlyMap<string, string>
    try {
      entries = readZipEntries(archive, [ECI_ENTRY, BENCHMARK_ENTRY])
    } catch (error) {
      if (error instanceof ZipFormatError) {
        throw new EpochRequestError(`압축 파일을 읽을 수 없다: ${error.message}`, url)
      }
      throw error
    }
    const eci = EpochBenchmarkConnector.parse(
      ECI_ENTRY,
      entries.get(ECI_ENTRY) ?? '',
      eciRowSchema,
      url,
    )
    const benchmarks = EpochBenchmarkConnector.parse(
      BENCHMARK_ENTRY,
      entries.get(BENCHMARK_ENTRY) ?? '',
      benchmarkRowSchema,
      url,
    )
    return Object.freeze({
      archive,
      eci,
      benchmarks,
      request: Object.freeze({
        url,
        status,
        bytes: archive.length,
        retrievedAt: observedAt.toISOString(),
        sha256: createHash('sha256').update(archive).digest('hex'),
        rows: Object.freeze({ eci: eci.length, benchmarks: benchmarks.length }),
      }),
    })
  }

  private async download(): Promise<{ status: number; archive: Uint8Array }> {
    let response: Response
    try {
      response = await this.fetch(this.url, {
        headers: { accept: 'application/zip', 'user-agent': EPOCH_USER_AGENT },
      })
    } catch (error) {
      throw new EpochRequestError(`요청에 실패했다: ${String(error)}`, this.url)
    }
    if (!response.ok) {
      throw new EpochRequestError(`응답 상태가 ${response.status}이다.`, this.url, response.status)
    }
    const tooLarge = () =>
      new EpochRequestError(`응답 크기가 한도 ${this.maxArchiveBytes}바이트를 넘는다.`, this.url)
    const declared = Number(response.headers.get('content-length') ?? Number.NaN)
    if (declared > this.maxArchiveBytes) {
      throw tooLarge()
    }
    const archive = new Uint8Array(await response.arrayBuffer())
    if (archive.length > this.maxArchiveBytes) {
      throw tooLarge()
    }
    return { status: response.status, archive }
  }

  private static parse<T>(entry: string, text: string, schema: z.ZodType<T>, url: string): T[] {
    const file = entry.split('/').at(-1) ?? entry
    let records: Record<string, string>[]
    try {
      records = parseCsvRecords(text)
    } catch (error) {
      throw new EpochSchemaError('CSV를 읽을 수 없다.', url, [
        { path: file, message: error instanceof Error ? error.message : String(error) },
      ])
    }
    const parsed = z.array(schema).safeParse(records)
    if (!parsed.success) {
      throw new EpochSchemaError(
        'CSV가 스키마와 다르다.',
        url,
        parsed.error.issues.map((issue) => ({
          path: [file, ...issue.path.map(String)].join('.'),
          message: issue.message,
        })),
      )
    }
    return parsed.data
  }
}
