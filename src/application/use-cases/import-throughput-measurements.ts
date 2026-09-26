import { MAX_THROUGHPUT_CURVE_POINTS } from '@/application/dtos/scenario-input'
import type {
  MeasurementRowErrorDto,
  ThroughputCurveImportDto,
  ThroughputImportDto,
  ThroughputMeasurementDto,
} from '@/application/dtos/throughput-import'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import {
  MEASUREMENT_FIELDS,
  type MeasurementField,
  type ThroughputMeasurementParser,
  type ThroughputMeasurementRecord,
} from '@/application/ports/throughput-measurement-parser'
import type { SourcedValue } from '@/application/reference-data/reference-release'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import { decimalIssues, MIN_THROUGHPUT } from '@/application/scenario/scenario-validation'
import { monthlyThroughputOf } from '@/domain/services/throughput'
import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 열별 최대 글자 수다. 출처, 모델, 하드웨어, 응답 속도를 이어 시나리오의 처리량 출처(200자 이하)로 기록하므로
 * 합계가 200자를 넘지 않게 정한다.
 */
const MAX_LENGTHS: Readonly<Record<MeasurementField, number>> = {
  model: 60,
  hardware: 40,
  interactivity: 20,
  tokensPerSecondPerGpu: 20,
  source: 60,
  measuredAt: 10,
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * 처리량 측정값 파일(모델, 하드웨어, 응답 속도, GPU당 초당 처리량, 출처, 측정일)을 읽는다.
 * 초당 처리량은 기준정보의 가동률로 GPU당 월 처리량으로 바꾸고, 같은 모델, 하드웨어, 출처의 측정값을
 * 시나리오에 적용할 처리량 곡선 하나로 만든다. 값이 잘못된 행은 행 번호와 함께 오류로 반환하고 나머지 행은 가져온다.
 */
export class ImportThroughputMeasurements {
  constructor(
    private readonly dependencies: {
      readonly referenceData: ReferenceDataRepository
      readonly parser: ThroughputMeasurementParser
    },
  ) {}

  execute(text: string, releaseId?: string): Promise<Result<ThroughputImportDto>> {
    return runUseCase(async () => {
      const { referenceData, parser } = this.dependencies
      const release = await referenceData.getRelease(
        releaseId ?? (await referenceData.getDefaultReleaseId()),
      )
      const { utilization } = release.gpuSizing
      const parsed = parser.parse(text)
      const measurements: ThroughputMeasurementDto[] = []
      const errors: MeasurementRowErrorDto[] = [...parsed.errors]
      for (const record of parsed.records) {
        const result = measurementOf(record, utilization)
        if (result.ok) {
          measurements.push(result.measurement)
        } else {
          errors.push(...result.errors)
        }
      }
      const curves: ThroughputCurveImportDto[] = []
      for (const rows of groupByCurve(measurements)) {
        const result = curveOf(rows)
        if (result.ok) {
          curves.push(result.curve)
        } else {
          errors.push(result.error)
        }
      }
      return deepFreeze({
        utilization: {
          value: utilization.value.toString(),
          ...(utilization.sourceRef === undefined ? {} : { sourceRef: utilization.sourceRef }),
        },
        measurements,
        curves,
        errors: errors.toSorted((left, right) => left.rowNumber - right.rowNumber),
      })
    })
  }
}

type MeasurementResult =
  | { readonly ok: true; readonly measurement: ThroughputMeasurementDto }
  | { readonly ok: false; readonly errors: readonly MeasurementRowErrorDto[] }

function measurementOf(
  record: ThroughputMeasurementRecord,
  utilization: SourcedValue<Decimal>,
): MeasurementResult {
  const errors = MEASUREMENT_FIELDS.flatMap((field) => fieldErrors(record, field))
  if (errors.length > 0) {
    return { ok: false, errors }
  }
  const converted = monthlyThroughputOf({
    tokensPerSecondPerGpu: Decimal.parse(record.tokensPerSecondPerGpu),
    utilization: utilization.value,
    ...(utilization.sourceRef === undefined ? {} : { utilizationSourceRef: utilization.sourceRef }),
  })
  if (converted.tokensPerGpuPerMonth.compare(MIN_THROUGHPUT) < 0) {
    return {
      ok: false,
      errors: [
        rowError(
          record,
          'tokensPerSecondPerGpu',
          'OUT_OF_RANGE',
          '가동률을 적용한 월 처리량이 1토큰보다 작다',
        ),
      ],
    }
  }
  const { rowNumber, model, hardware, interactivity, source, measuredAt } = record
  return {
    ok: true,
    measurement: {
      rowNumber,
      model,
      hardware,
      interactivity,
      tokensPerSecondPerGpu: record.tokensPerSecondPerGpu,
      tokensPerGpuPerMonth: converted.tokensPerGpuPerMonth.toString(),
      source,
      measuredAt,
      evidence: toEvidenceDto(converted.evidence),
    },
  }
}

/** 측정값을 모델, 하드웨어, 출처별로 나눈다. 조합이 파일에 처음 나온 순서를 유지한다. */
function groupByCurve(
  measurements: readonly ThroughputMeasurementDto[],
): ThroughputMeasurementDto[][] {
  const groups = new Map<string, ThroughputMeasurementDto[]>()
  for (const measurement of measurements) {
    const key = JSON.stringify([measurement.model, measurement.hardware, measurement.source])
    groups.set(key, [...(groups.get(key) ?? []), measurement])
  }
  return [...groups.values()]
}

type CurveResult =
  | { readonly ok: true; readonly curve: ThroughputCurveImportDto }
  | { readonly ok: false; readonly error: MeasurementRowErrorDto }

/**
 * 측정값으로 처리량 곡선을 만든다. 응답 속도가 같거나 더 빠른 측정값의 처리량이 같거나 높으면, 그 측정값으로
 * 같은 목표를 더 적은 GPU로 처리할 수 있으므로 곡선에서 제외한다. 따라서 곡선은 응답 속도가 높을수록 처리량이
 * 낮다. 곡선의 측정일은 곡선에 사용한 측정값 중 가장 최근 날짜다.
 */
function curveOf(rows: readonly ThroughputMeasurementDto[]): CurveResult {
  const first = required(rows[0], 'curve.rows')
  const points = rows
    .map((row) => ({
      row,
      interactivity: Decimal.parse(row.interactivity),
      throughput: Decimal.parse(row.tokensPerGpuPerMonth),
    }))
    .toSorted(
      (left, right) =>
        right.interactivity.compare(left.interactivity) ||
        right.throughput.compare(left.throughput),
    )
  const kept: typeof points = []
  const excluded: number[] = []
  for (const point of points) {
    const fastest = kept.at(-1)
    if (fastest !== undefined && point.throughput.compare(fastest.throughput) <= 0) {
      excluded.push(point.row.rowNumber)
    } else {
      kept.push(point)
    }
  }
  const frontier = kept.toReversed()
  if (frontier.length > MAX_THROUGHPUT_CURVE_POINTS) {
    return {
      ok: false,
      error: {
        rowNumber: first.rowNumber,
        code: 'TOO_MANY_POINTS',
        message: `곡선 측정점은 ${MAX_THROUGHPUT_CURVE_POINTS}개까지 사용한다`,
      },
    }
  }
  const slowest = required(frontier[0], 'curve.frontier')
  const { model, hardware, source } = first
  return {
    ok: true,
    curve: {
      model,
      hardware,
      source,
      rowNumbers: frontier.map(({ row }) => row.rowNumber),
      excludedRowNumbers: excluded.toSorted((left, right) => left - right),
      throughput: {
        tokensPerGpuPerMonth: slowest.row.tokensPerGpuPerMonth,
        source: 'measured',
        sourceRef: [source, model, hardware].join(' · '),
        measuredAt: frontier
          .map(({ row }) => row.measuredAt)
          .reduce((latest, date) => (date > latest ? date : latest)),
        curve: frontier.map(({ row, interactivity }) => ({
          interactivity: interactivity.toString(),
          tokensPerGpuPerMonth: row.tokensPerGpuPerMonth,
        })),
      },
    },
  }
}

function fieldErrors(
  record: ThroughputMeasurementRecord,
  field: MeasurementField,
): MeasurementRowErrorDto[] {
  const value = record[field]
  if (value.length > MAX_LENGTHS[field]) {
    return [rowError(record, field, 'TOO_LONG', `${MAX_LENGTHS[field]}자 이하로 입력한다`)]
  }
  if (field === 'interactivity' || field === 'tokensPerSecondPerGpu') {
    return decimalIssues(value, field, { positive: true }).map(({ code, message }) =>
      rowError(record, field, code, message),
    )
  }
  if (field === 'measuredAt' && !isCalendarDate(value)) {
    return [rowError(record, field, 'INVALID_DATE', '달력에 있는 날짜(YYYY-MM-DD)가 아니다')]
  }
  return []
}

function rowError(
  record: ThroughputMeasurementRecord,
  field: MeasurementField,
  code: string,
  message: string,
): MeasurementRowErrorDto {
  return { rowNumber: record.rowNumber, field, code, message }
}

/** 윤년을 반영해 달력에 있는 날짜인지 확인한다. 시간대의 영향을 받지 않도록 Date를 쓰지 않는다. */
function isCalendarDate(text: string): boolean {
  const match = DATE_PATTERN.exec(text)
  if (match === null) {
    return false
  }
  const [year, month, day] = [match[1], match[2], match[3]].map(Number) as [number, number, number]
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  return days !== undefined && day >= 1 && day <= days
}
