import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseTimestamp } from './context'
import type { BenchmarkTailLatencyRow } from '@/domain/platform/benchmarks/benchmark-group'
export interface EnterprisePublicBenchmarkObservation {
  readonly tailLatency?: BenchmarkTailLatencyRow
  readonly id: string
  readonly model: string
  readonly hardware: string
  readonly benchmark_type: string
  readonly isl: number | null
  readonly osl: number | null
  readonly metrics: Readonly<Record<string, unknown>>
}
export function enterprisePowerValidity(
  metrics: Readonly<Record<string, unknown>>,
): 'valid' | 'invalid' | 'unconfirmed' {
  if (metrics.power_valid === 0) return 'invalid'
  return metrics.power_valid === 1 && metrics.power_metric_schema_version === 2
    ? 'valid'
    : 'unconfirmed'
}
export function selectEnterprisePublicBenchmarkObservations(
  rows: readonly EnterprisePublicBenchmarkObservation[],
  target: { readonly model: string; readonly inputTokens: number; readonly outputTokens: number },
) {
  if (
    !target.model ||
    !Number.isSafeInteger(target.inputTokens) ||
    !Number.isSafeInteger(target.outputTokens) ||
    target.inputTokens <= 0 ||
    target.outputTokens <= 0
  )
    throw new InvalidInputError('target', '모델과 양의 정확 입출력 길이가 필요합니다.')
  const selected: EnterprisePublicBenchmarkObservation[] = [],
    excluded: { id: string; reason: string }[] = []
  for (const row of rows) {
    const reason =
      row.model !== target.model
        ? 'MODEL_MISMATCH'
        : row.benchmark_type !== 'single_turn'
          ? 'SCENARIO_MISMATCH'
          : row.isl !== target.inputTokens || row.osl !== target.outputTokens
            ? 'LENGTH_MISMATCH'
            : enterprisePowerValidity(row.metrics) !== 'valid'
              ? 'STRICT_V2_UNCONFIRMED'
              : null
    if (reason === null) selected.push(row)
    else excluded.push({ id: row.id, reason })
  }
  return {
    selected,
    excluded,
    requestRows: rows.length,
    selectedRows: selected.length,
    excludedRows: excluded.length,
    availabilityMeaning: 'measured_configuration_found' as const,
    providerInventoryConfirmed: false as const,
    customerQualityConfirmed: false as const,
  }
}
export function enterpriseBenchmarkReliability(successes: number, total: number) {
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(successes) ||
    total < 0 ||
    successes < 0 ||
    successes > total
  )
    throw new InvalidInputError(
      'reliability',
      '성공 건수와 전체 시험 건수의 범위가 유효하지 않습니다.',
    )
  return total === 0
    ? { status: 'unmeasured' as const, successes, total, successRate: null }
    : { status: 'measured' as const, successes, total, successRate: successes / total }
}
export function enterprisePublicReferenceFreshness(
  generatedAt: string | null,
  maxAgeDays: number,
  at: string,
  mode: 'current' | 'historical_reference',
) {
  assertEnterpriseTimestamp(at, 'at')
  if (
    !Number.isSafeInteger(maxAgeDays) ||
    maxAgeDays < 0 ||
    !['current', 'historical_reference'].includes(mode)
  )
    throw new InvalidInputError('maxAgeDays', '기준의 유효한 최대 연령과 평가 모드가 필요합니다.')
  if (generatedAt === null)
    return { status: 'unconfirmed' as const, ageDays: null, automaticPublicationAllowed: false }
  assertEnterpriseTimestamp(generatedAt, 'generatedAt')
  const ageDays = (Date.parse(at) - Date.parse(generatedAt)) / 86400000
  const status = ageDays < 0 ? 'unconfirmed' : ageDays > maxAgeDays ? 'stale' : 'fresh'
  return { status, ageDays, automaticPublicationAllowed: mode === 'current' && status === 'fresh' }
}
export function summarizeEnterprisePublicAudit(
  checks: readonly { readonly id: string; readonly status: 'pass' | 'fail' | 'skipped' }[],
) {
  if (checks.some((check) => !['pass', 'fail', 'skipped'].includes(check.status)))
    throw new InvalidInputError('checks', '감사 상태를 그대로 기록해야 합니다.')
  return {
    checks: checks.map((check) => ({ ...check })),
    passed: checks.filter((check) => check.status === 'pass').length,
    failed: checks.filter((check) => check.status === 'fail').length,
    skipped: checks.filter((check) => check.status === 'skipped').length,
    allChecksPassed: checks.length > 0 && checks.every((check) => check.status === 'pass'),
  }
}
