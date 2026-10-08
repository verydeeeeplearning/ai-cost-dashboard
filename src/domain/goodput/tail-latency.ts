import { InvalidInputError } from '@/domain/errors/domain-error'
import { nonNegative, text } from './validation'

export type TailLatencyUnit = 's' | 'ms' | 'us' | 'ns'
export type TailLatencyKind = 'ttft' | 'itl'

/** 해시 검증과 원시 행 보존은 어댑터가 맡고 도메인은 동일 행 연결을 검사한다. */
export interface TailLatencyRawRowRef {
  readonly rowId: string
  readonly rawRowHash: string
}
export interface TailLatencyMetric {
  readonly kind: TailLatencyKind
  readonly statistic: 'p99'
  readonly value: string
  readonly unit: TailLatencyUnit
  /** 원문 JSON Pointer다. p99_ttft, ttft_p99, ttft/p99 또는 대응 ITL 필드를 지원한다. 단위 접미사는 명시 단위와 같아야 한다. */
  readonly sourceField: string
  readonly row: TailLatencyRawRowRef
}
export interface TailLatencyRow extends TailLatencyRawRowRef {
  /** 미입수는 null이며 평균·중앙값으로 채우지 않는다. */
  readonly ttftP99: TailLatencyMetric | null
  readonly itlP99: TailLatencyMetric | null
}
export interface TailLatencyLimit {
  readonly value: string
  readonly unit: TailLatencyUnit
}
export interface TailLatencyLimits {
  readonly ttft: TailLatencyLimit
  readonly itl: TailLatencyLimit
}
export type TailLatencyStatus = 'satisfied' | 'violated' | 'undetermined'
interface TailLatencyCheckEvidence {
  readonly kind: TailLatencyKind
  readonly row: TailLatencyRawRowRef
  readonly sourceField: string | null
  readonly measured: Pick<TailLatencyMetric, 'statistic' | 'value' | 'unit'> | null
  readonly limit: TailLatencyLimit
}
export type TailLatencyCheck = TailLatencyCheckEvidence &
  (
    | { readonly status: 'satisfied'; readonly reasonCode: 'P99_WITHIN_LIMIT' }
    | { readonly status: 'violated'; readonly reasonCode: 'P99_LIMIT_EXCEEDED' }
    | { readonly status: 'undetermined'; readonly reasonCode: 'P99_MISSING' }
  )
export interface TailLatencyEvaluation {
  readonly engineVersion: 'goodput-tail-latency-v1'
  readonly status: TailLatencyStatus
  readonly row: TailLatencyRawRowRef
  readonly checks: { readonly ttft: TailLatencyCheck; readonly itl: TailLatencyCheck }
}

const nanosecondsPerUnit: Readonly<Record<TailLatencyUnit, bigint>> = {
  s: 1000000000n,
  ms: 1000000n,
  us: 1000n,
  ns: 1n,
}

function assertObject(value: unknown, field: string): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new InvalidInputError(field, '명시적인 입력 객체가 필요하다.')
}
function assertRowRef(row: TailLatencyRawRowRef, field: string): void {
  assertObject(row, field)
  text(row.rowId, field + '.rowId')
  if (row.rowId !== row.rowId.trim())
    throw new InvalidInputError(field + '.rowId', '행 ID의 앞뒤 공백은 허용하지 않는다.')
  if (typeof row.rawRowHash !== 'string' || !/^[0-9a-f]{64}$/.test(row.rawRowHash))
    throw new InvalidInputError(field + '.rawRowHash', '소문자 SHA-256 원시 행 해시가 필요하다.')
}

/** 소수 12자리 입력을 정수 비율로 비교하므로 단위 변환에서 반올림하지 않는다. */
function exactNanoseconds(
  value: TailLatencyLimit,
  field: string,
): {
  numerator: bigint
  denominator: bigint
} {
  assertObject(value, field)
  if (!['s', 'ms', 'us', 'ns'].includes(value.unit))
    throw new InvalidInputError(field + '.unit', 's·ms·us·ns의 명시적인 지연 단위가 필요하다.')
  const normalized = nonNegative(value.value, field + '.value').toString()
  const [whole, fraction = ''] = normalized.split('.')
  return {
    numerator: BigInt(whole + fraction) * nanosecondsPerUnit[value.unit],
    denominator: 10n ** BigInt(fraction.length),
  }
}

function assertMetric(
  value: TailLatencyMetric | null,
  kind: TailLatencyKind,
  row: TailLatencyRawRowRef,
): void {
  if (value === null) return
  const field = kind + 'P99'
  assertObject(value, field)
  if (value.kind !== kind)
    throw new InvalidInputError(field + '.kind', '지연 항목과 측정 종류가 일치해야 한다.')
  if (value.statistic !== 'p99')
    throw new InvalidInputError(field + '.statistic', '평균·중앙값 대신 실제 p99가 필요하다.')
  text(value.sourceField, field + '.sourceField')
  const endings = ['/p99_' + kind, '/' + kind + '_p99', '/' + kind + '/p99']
  if (
    !value.sourceField.startsWith('/') ||
    !endings.some(
      (ending) =>
        value.sourceField.endsWith(ending) || value.sourceField.endsWith(ending + '_' + value.unit),
    ) ||
    /(?:^|[\/_.-])(?:mean|avg|average|median|p50|p90|p95)(?:$|[\/_.-])/.test(value.sourceField)
  )
    throw new InvalidInputError(
      field + '.sourceField',
      '해당 p99 원시 필드가 필요하며 평균·TPOT 등 다른 지표로 대체할 수 없다.',
    )
  assertRowRef(value.row, field + '.row')
  if (value.row.rowId !== row.rowId || value.row.rawRowHash !== row.rawRowHash)
    throw new InvalidInputError(field + '.row', '두 지연은 같은 원시 행 ID와 해시여야 한다.')
  exactNanoseconds(value, field)
}

function check(
  kind: TailLatencyKind,
  metric: TailLatencyMetric | null,
  limit: TailLatencyLimit,
  row: TailLatencyRawRowRef,
): TailLatencyCheck {
  const evidence: TailLatencyCheckEvidence = {
    kind,
    row: { ...row },
    sourceField: metric?.sourceField ?? null,
    measured:
      metric === null
        ? null
        : { statistic: metric.statistic, value: metric.value, unit: metric.unit },
    limit: { value: limit.value, unit: limit.unit },
  }
  if (metric === null) return { ...evidence, status: 'undetermined', reasonCode: 'P99_MISSING' }
  const measured = exactNanoseconds(metric, kind + 'P99')
  const threshold = exactNanoseconds(limit, 'limits.' + kind)
  return measured.numerator * threshold.denominator <= threshold.numerator * measured.denominator
    ? { ...evidence, status: 'satisfied', reasonCode: 'P99_WITHIN_LIMIT' }
    : { ...evidence, status: 'violated', reasonCode: 'P99_LIMIT_EXCEEDED' }
}

/** 기술 지연 한도의 AND 판정이다. 공동 통과율·업무 E2E·실현 성과를 산정하지 않는다. */
export function evaluateTailLatency(
  row: TailLatencyRow,
  limits: TailLatencyLimits,
): TailLatencyEvaluation {
  assertRowRef(row, 'row')
  assertObject(limits, 'limits')
  exactNanoseconds(limits.ttft, 'limits.ttft')
  exactNanoseconds(limits.itl, 'limits.itl')
  assertMetric(row.ttftP99, 'ttft', row)
  assertMetric(row.itlP99, 'itl', row)
  const ref = { rowId: row.rowId, rawRowHash: row.rawRowHash }
  const ttft = check('ttft', row.ttftP99, limits.ttft, ref)
  const itl = check('itl', row.itlP99, limits.itl, ref)
  const statuses = [ttft.status, itl.status]
  return {
    engineVersion: 'goodput-tail-latency-v1',
    status: statuses.includes('violated')
      ? 'violated'
      : statuses.includes('undetermined')
        ? 'undetermined'
        : 'satisfied',
    row: ref,
    checks: { ttft, itl },
  }
}
