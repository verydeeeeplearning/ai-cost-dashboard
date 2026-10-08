import type {
  TailLatencyLimits,
  TailLatencyMetric,
  TailLatencyRow,
} from '@/domain/goodput/tail-latency'

/** 모든 양의 p99 값은 합성 시험 자료이며 공개·고객 실측을 뜻하지 않는다. */
export const SYNTHETIC_TAIL_ROW_REF = {
  rowId: 'synthetic-tail-row-001',
  rawRowHash: 'a'.repeat(64),
}
export const SYNTHETIC_TAIL_LIMITS: TailLatencyLimits = {
  ttft: { value: '100', unit: 'ms' },
  itl: { value: '10', unit: 'ms' },
}
export function syntheticTailRow(
  ttft: string | null = '100',
  itl: string | null = '10',
): TailLatencyRow {
  const metric = (kind: 'ttft' | 'itl', value: string | null): TailLatencyMetric | null =>
    value === null
      ? null
      : {
          kind,
          statistic: 'p99',
          value,
          unit: 'ms',
          sourceField: '/metrics/p99_' + kind,
          row: { ...SYNTHETIC_TAIL_ROW_REF },
        }
  return {
    ...SYNTHETIC_TAIL_ROW_REF,
    ttftP99: metric('ttft', ttft),
    itlP99: metric('itl', itl),
  }
}
