import { z } from 'zod'

// Epoch AI 벤치마크 자료(benchmark_data.zip)의 CSV 2개의 스키마다. 열 이름은 2026-09-30에 내려받은 파일을 기준으로
// 하고, 스냅숏에 사용하는 열만 검사한다. 알 수 없는 열은 허용한다. 숫자 열은 원래 문자열을 유지하고, 스냅숏을 만들 때
// 소수점 이하 12자리 이하로 바꾼다.

const nonEmpty = z.string().trim().min(1)
const numberText = z
  .string()
  .refine((value) => value.trim() !== '' && Number.isFinite(Number(value)), '유한한 숫자여야 한다')
/** 빈 문자열은 값 없음으로 읽는다. ECI의 기준 모델(예를 들어 GPT-5)은 고정값이라 신뢰 구간이 비어 있다. */
const optionalNumberText = z.union([z.literal('').transform(() => undefined), numberText])
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 한다')

/** epoch_capabilities_index/eci_scores.csv의 행이다. */
export const eciRowSchema = z
  .object({
    Model: nonEmpty,
    'Display name': nonEmpty,
    eci: numberText,
    eci_ci_low: optionalNumberText,
    eci_ci_high: optionalNumberText,
    date: isoDate,
    Organization: z.string(),
    'Accessibility group': z.string(),
  })
  .superRefine((row, context) => {
    if ((row.eci_ci_low === undefined) !== (row.eci_ci_high === undefined))
      context.addIssue({
        code: 'custom',
        path: ['eci_ci_low'],
        message: '신뢰 구간은 하한과 상한을 함께 기록해야 한다',
      })
  })
  .transform((row) => ({
    model: row.Model,
    displayName: row['Display name'],
    eci: row.eci,
    // 신뢰 구간은 하한과 상한이 모두 있을 때만 기록한다.
    ...(row.eci_ci_low === undefined || row.eci_ci_high === undefined
      ? {}
      : { eciLow: row.eci_ci_low, eciHigh: row.eci_ci_high }),
    releaseDate: row.date,
    organization: row.Organization,
    accessibility: row['Accessibility group'],
  }))

/** epoch_capabilities_index/processed_data_for_eci.csv의 행이다. 모델 이름은 ECI 표와 같은 Model 열을 사용한다. */
export const benchmarkRowSchema = z
  .object({ Model: nonEmpty, benchmark: nonEmpty, performance: numberText })
  .catchall(z.string())
  .transform((row) => ({
    model: row.Model,
    benchmark: row.benchmark,
    performance: row.performance,
    conditions: Object.fromEntries(
      Object.entries(row).filter(
        ([key, value]) => !['Model', 'benchmark', 'performance'].includes(key) && value !== '',
      ),
    ),
  }))

export type EpochEciRow = z.output<typeof eciRowSchema>
export type EpochBenchmarkRow = Omit<z.output<typeof benchmarkRowSchema>, 'conditions'> & {
  readonly conditions?: Readonly<Record<string, string>>
}
