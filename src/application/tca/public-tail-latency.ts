import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  evaluateTailLatency,
  type TailLatencyEvaluation,
  type TailLatencyLimits,
} from '@/domain/goodput/tail-latency'
import {
  selectEnterprisePublicBenchmarkObservations,
  type EnterprisePublicBenchmarkObservation,
} from '@/domain/enterprise/public-evidence-observation'
import type {
  EnterpriseFixedPublicObservations,
  EnterprisePublicObservationReader,
} from '@/application/enterprise/ports/public-evidence-observation-reader'

export interface TcaPublicTailLatencyRequest {
  readonly revisionId: string
  readonly normalizedHash: string
  readonly rowId: string
  readonly model: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly limits: TailLatencyLimits
}
export type TcaPublicTailLatencySource = Pick<
  EnterpriseFixedPublicObservations,
  | 'revisionId'
  | 'sourceKind'
  | 'syntheticDependency'
  | 'rights'
  | 'normalizedHash'
  | 'rawBytesHash'
  | 'retrievedAt'
  | 'sourceLocation'
>
export interface TcaFixedPublicTailLatency {
  readonly source: TcaPublicTailLatencySource
  readonly row: EnterprisePublicBenchmarkObservation
}
export interface TcaPublicTailLatencyResult {
  readonly scope: 'public_benchmark_configuration'
  readonly source: TcaPublicTailLatencySource
  readonly conditions: {
    readonly model: string
    readonly hardware: string
    readonly benchmarkType: 'single_turn'
    readonly inputTokens: number
    readonly outputTokens: number
  }
  readonly rawRowHashVersion: 'inferencex-json-row/1'
  readonly rawRowCanonicalJson: string
  readonly evaluation: TailLatencyEvaluation
  readonly jointSuccessRate: null
  readonly customerQualityConfirmed: false
  readonly publicationAllowed: false
}
export interface TcaPublicTailLatencyManifest {
  readonly request: TcaPublicTailLatencyRequest
  readonly source: TcaPublicTailLatencySource
  readonly rawRow: {
    readonly rowId: string
    readonly hash: string
    readonly hashVersion: 'inferencex-json-row/1'
  }
  readonly evaluationHash: string
}

/** 서버의 고정 공개 reader만 사용한다. 원문 행·측정 단위를 요청에서 받지 않는다. */
export async function readTcaPublicTailLatency(
  reader: EnterprisePublicObservationReader,
  request: TcaPublicTailLatencyRequest,
): Promise<TcaFixedPublicTailLatency> {
  const fixed = await reader.readFixed(request.revisionId)
  if (!fixed) throw new PlatformError('NOT_FOUND')
  if (fixed.normalizedHash !== request.normalizedHash) throw new PlatformError('STALE_REVISION')
  const selected = selectEnterprisePublicBenchmarkObservations(fixed.rows, request)
  const matches = selected.selected.filter((row) => row.id === request.rowId)
  if (matches.length !== 1) throw new PlatformError('VALIDATION_FAILED')
  const {
    revisionId,
    sourceKind,
    syntheticDependency,
    rights,
    normalizedHash,
    rawBytesHash,
    retrievedAt,
    sourceLocation,
  } = fixed
  return {
    source: {
      revisionId,
      sourceKind,
      syntheticDependency,
      rights,
      normalizedHash,
      rawBytesHash,
      retrievedAt,
      sourceLocation,
    },
    row: matches[0]!,
  }
}

/** 같은 행 p99의 기술 참고만 고정한다. 업무 분모·공동 통과율과 원장 금액은 변경하지 않는다. */
export async function evaluateTcaPublicTailLatency(
  request: TcaPublicTailLatencyRequest | undefined,
  fixed: TcaFixedPublicTailLatency | undefined,
  hasher: Hasher,
): Promise<{
  readonly manifest: TcaPublicTailLatencyManifest
  readonly result: TcaPublicTailLatencyResult
} | null> {
  if (!request) {
    if (fixed) throw new PlatformError('INTEGRITY_VIOLATION')
    return null
  }
  if (!fixed) throw new PlatformError('VALIDATION_REQUIRED')
  const { source, row } = fixed
  const tail = row.tailLatency
  if (!tail) throw new PlatformError('VALIDATION_REQUIRED')
  if (
    source.revisionId !== request.revisionId ||
    source.normalizedHash !== request.normalizedHash ||
    source.sourceKind !== 'public_benchmark' ||
    source.rights !== 'unconfirmed' ||
    source.rawBytesHash !== null ||
    row.id !== request.rowId ||
    tail.rowId !== row.id ||
    tail.rawRowHashVersion !== 'inferencex-json-row/1' ||
    selectEnterprisePublicBenchmarkObservations([row], request).selectedRows !== 1 ||
    (await hasher.sha256Hex(tail.rawRowCanonicalJson)) !== tail.rawRowHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(tail.rawRowCanonicalJson) as Record<string, unknown>
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  if (
    !raw ||
    canonicalJson(raw) !== tail.rawRowCanonicalJson ||
    raw.id !== row.id ||
    raw.model !== row.model ||
    raw.hardware !== row.hardware ||
    raw.benchmark_type !== row.benchmark_type ||
    raw.isl !== row.isl ||
    raw.osl !== row.osl
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const evaluation = evaluateTailLatency(tail, request.limits)
  return {
    manifest: {
      request,
      source,
      rawRow: { rowId: tail.rowId, hash: tail.rawRowHash, hashVersion: tail.rawRowHashVersion },
      evaluationHash: await hasher.sha256Hex(canonicalJson(evaluation)),
    },
    result: {
      scope: 'public_benchmark_configuration',
      source,
      conditions: {
        model: row.model,
        hardware: row.hardware,
        benchmarkType: 'single_turn',
        inputTokens: request.inputTokens,
        outputTokens: request.outputTokens,
      },
      rawRowHashVersion: tail.rawRowHashVersion,
      rawRowCanonicalJson: tail.rawRowCanonicalJson,
      evaluation,
      jointSuccessRate: null,
      customerQualityConfirmed: false,
      publicationAllowed: false,
    },
  }
}
