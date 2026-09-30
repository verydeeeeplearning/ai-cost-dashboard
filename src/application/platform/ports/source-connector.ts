import type { BenchmarkRow } from '@/domain/platform/benchmarks/benchmark-group'
import type { CatalogSourceRecord, EvidenceRecord } from './ingestion'
import type { SourcePriceRow } from './reference-file-parser'

/**
 * 외부 출처 수집의 실패다. code는 실행의 lastErrorCode로 저장하고, retryable은 같은 커서에서 다시 시도할 수 있는지를
 * 나타낸다. 메시지에는 응답 본문, 인증 키, 쿼리 문자열을 넣지 않는다.
 */
export class SourceConnectorError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'SourceConnectorError'
  }
}

/** 페이지 1개의 원문 근거다. 저장소는 이 값으로 원문 바이트와 해시, 허용 메타데이터를 기록한다. */
export interface SourcePageEvidence {
  readonly sourceUrl: string
  readonly contentType: EvidenceRecord['contentType']
  readonly bytes: Uint8Array
  readonly observedAt: Date
  readonly metadata: Readonly<Record<string, string | number>>
}

/** 행을 만들지 않은 원문 항목과 사유다. 예를 들어 요청마다 가격이 달라지는 모델, 지원하지 않는 OS 가격이다. */
export interface SkippedSourceItem {
  readonly location: string
  readonly code: string
}

/**
 * 공개 벤치마크의 측정 행 1개다(UC27). 커넥터는 원문의 값만 측정 행으로 옮기고, 곡선 조건별 묶기와 비지배점 선택은
 * 정규화가 수행한다.
 */
export interface SourceBenchmarkRow {
  /** 원문 안의 위치다. 예를 들어 minimaxm3[3]이다. */
  readonly location: string
  readonly row: BenchmarkRow
  /** 측정에 사용한 서빙 컨테이너 이미지다. */
  readonly image?: string
}

export interface SourcePage {
  readonly evidence: SourcePageEvidence
  /** 정규화(UC46) 전의 가격 행이다. 커넥터는 원문에 있는 값만 넣고, 모델 대응이나 단가 환산을 추정하지 않는다. */
  readonly rows: readonly SourcePriceRow[]
  /** 성능 출처의 측정 행이다. 가격 출처는 비워 둔다. */
  readonly benchmarkRows?: readonly SourceBenchmarkRow[]
  readonly skipped: readonly SkippedSourceItem[]
  /** 다음 페이지의 커서다. 마지막 페이지이면 null이다. */
  readonly nextCursor: string | null
}

/**
 * 등록한 출처 1개의 가격 페이지를 읽는다. 구현은 서버 등록부의 주소만 요청하고, 응답 구조가 필수 의미와 다르면
 * 후보를 만들지 않고 SourceConnectorError를 던진다.
 */
export interface SourceConnector {
  readonly parserVersion: string
  fetchPage(cursor: string | null): Promise<SourcePage>
}

/** 출처 행의 커넥터 종류에 맞는 커넥터를 서버 등록부에서 찾는다. 등록하지 않은 종류는 null이다. */
export interface SourceConnectorResolver {
  connectorFor(source: CatalogSourceRecord): SourceConnector | null
}
