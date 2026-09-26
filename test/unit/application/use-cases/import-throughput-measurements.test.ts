import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import type {
  ParsedThroughputMeasurements,
  ThroughputMeasurementParser,
  ThroughputMeasurementRecord,
} from '@/application/ports/throughput-measurement-parser'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import { ImportThroughputMeasurements } from '@/application/use-cases/import-throughput-measurements'
import { FakeReferenceDataRepository, syntheticRelease } from '../../../support/application'
import { d } from '../../../support/values'

class FakeParser implements ThroughputMeasurementParser {
  readonly texts: string[] = []

  constructor(private readonly result: ParsedThroughputMeasurements | ApplicationError) {}

  parse(text: string): ParsedThroughputMeasurements {
    this.texts.push(text)
    if (this.result instanceof ApplicationError) {
      throw this.result
    }
    return this.result
  }
}

function record(overrides: Partial<ThroughputMeasurementRecord> = {}): ThroughputMeasurementRecord {
  return {
    rowNumber: 2,
    model: 'Llama 4 Scout',
    hardware: 'H100',
    interactivity: '50',
    tokensPerSecondPerGpu: '1000',
    source: 'InferenceX',
    measuredAt: '2026-09-01',
    ...overrides,
  }
}

function createUseCase(
  parsed: ParsedThroughputMeasurements | ApplicationError,
  release: ReferenceRelease = syntheticRelease(),
) {
  const parser = new FakeParser(parsed)
  const referenceData = new FakeReferenceDataRepository(release)
  return { useCase: new ImportThroughputMeasurements({ referenceData, parser }), parser }
}

async function importOf(records: readonly ThroughputMeasurementRecord[]) {
  const { useCase } = createUseCase({ records, errors: [] })
  const result = await useCase.execute('csv')
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

describe('ImportThroughputMeasurements', () => {
  it('초당 처리량을 기준정보의 가동률로 GPU당 월 처리량으로 바꾸고 시나리오에 적용할 곡선을 만든다', async () => {
    // Act
    const imported = await importOf([record()])

    // Assert: 1,000 × 3,600 × 730 × 0.75
    expect(imported.utilization).toEqual({ value: '0.75', sourceRef: 'Sheet!U1' })
    expect(imported.errors).toEqual([])
    expect(imported.measurements).toEqual([
      {
        rowNumber: 2,
        model: 'Llama 4 Scout',
        hardware: 'H100',
        interactivity: '50',
        tokensPerSecondPerGpu: '1000',
        tokensPerGpuPerMonth: '1971000000',
        source: 'InferenceX',
        measuredAt: '2026-09-01',
        evidence: {
          formulaId: 'capacity.monthly_throughput',
          inputs: [
            { name: 'tokensPerSecondPerGpu', value: '1000', unit: 'tokens/s' },
            { name: 'utilization', value: '0.75', unit: 'ratio', sourceRef: 'Sheet!U1' },
          ],
          assumptions: [
            { code: 'SECONDS_PER_HOUR', value: '3600' },
            { code: 'HOURS_PER_MONTH', value: '730' },
          ],
        },
      },
    ])
    expect(imported.curves).toEqual([
      {
        model: 'Llama 4 Scout',
        hardware: 'H100',
        source: 'InferenceX',
        rowNumbers: [2],
        excludedRowNumbers: [],
        throughput: {
          tokensPerGpuPerMonth: '1971000000',
          source: 'measured',
          sourceRef: 'InferenceX · Llama 4 Scout · H100',
          measuredAt: '2026-09-01',
          curve: [{ interactivity: '50', tokensPerGpuPerMonth: '1971000000' }],
        },
      },
    ])
  })

  it('같은 모델, 하드웨어, 출처의 측정값을 응답 속도가 낮은 순서의 곡선 하나로 만든다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2, interactivity: '50', tokensPerSecondPerGpu: '1000' }),
      record({ rowNumber: 3, interactivity: '10', tokensPerSecondPerGpu: '2000' }),
      record({
        rowNumber: 4,
        hardware: 'B200',
        interactivity: '50',
        tokensPerSecondPerGpu: '3000',
      }),
      record({ rowNumber: 5, interactivity: '30', tokensPerSecondPerGpu: '1500' }),
    ])

    // Assert
    expect(imported.curves.map(({ hardware, rowNumbers }) => [hardware, rowNumbers])).toEqual([
      ['H100', [3, 5, 2]],
      ['B200', [4]],
    ])
    expect(imported.curves[0]?.throughput).toMatchObject({
      tokensPerGpuPerMonth: '3942000000',
      curve: [
        { interactivity: '10', tokensPerGpuPerMonth: '3942000000' },
        { interactivity: '30', tokensPerGpuPerMonth: '2956500000' },
        { interactivity: '50', tokensPerGpuPerMonth: '1971000000' },
      ],
    })
  })

  it('더 빠른 응답 속도에서 처리량이 같거나 높은 측정값이 있으면 곡선에서 제외한다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2, interactivity: '50', tokensPerSecondPerGpu: '1000' }),
      record({ rowNumber: 3, interactivity: '30', tokensPerSecondPerGpu: '800' }),
      record({ rowNumber: 4, interactivity: '50', tokensPerSecondPerGpu: '900' }),
      record({ rowNumber: 5, interactivity: '10', tokensPerSecondPerGpu: '2000' }),
    ])

    // Assert
    expect(imported.curves).toHaveLength(1)
    expect(imported.curves[0]?.rowNumbers).toEqual([5, 2])
    expect(imported.curves[0]?.excludedRowNumbers).toEqual([3, 4])
  })

  it('곡선의 측정일은 곡선에 사용한 측정값 중 가장 최근 날짜다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2, interactivity: '50', measuredAt: '2026-08-01' }),
      record({
        rowNumber: 3,
        interactivity: '10',
        tokensPerSecondPerGpu: '2000',
        measuredAt: '2026-09-15',
      }),
    ])

    // Assert
    expect(imported.curves[0]?.throughput.measuredAt).toBe('2026-09-15')
  })

  it('출처가 다른 측정값은 다른 곡선으로 만든다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2, source: 'InferenceX' }),
      record({ rowNumber: 3, source: 'In-house' }),
    ])

    // Assert
    expect(imported.curves.map(({ source }) => source)).toEqual(['InferenceX', 'In-house'])
  })

  it('곡선의 측정점이 64개를 넘으면 곡선을 만들지 않고 첫 행에 오류를 반환한다', async () => {
    // Act
    const imported = await importOf(
      Array.from({ length: 65 }, (_, index) =>
        record({
          rowNumber: index + 2,
          interactivity: String(index + 1),
          tokensPerSecondPerGpu: String(10000 - index),
        }),
      ),
    )

    // Assert
    expect(imported.curves).toEqual([])
    expect(imported.errors.map(({ rowNumber, code }) => [rowNumber, code])).toEqual([
      [2, 'TOO_MANY_POINTS'],
    ])
  })

  it('값이 범위를 벗어난 행은 행 번호, 필드와 함께 오류로 반환하고 나머지 행은 가져온다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2 }),
      record({ rowNumber: 3, tokensPerSecondPerGpu: '0' }),
      record({ rowNumber: 4, interactivity: '0' }),
      record({ rowNumber: 5, measuredAt: '2026-02-30' }),
      record({ rowNumber: 6, model: 'M'.repeat(61) }),
      record({ rowNumber: 7, tokensPerSecondPerGpu: '0.0000001' }),
    ])

    // Assert
    expect(imported.measurements.map(({ rowNumber }) => rowNumber)).toEqual([2])
    expect(imported.errors.map(({ rowNumber, field, code }) => [rowNumber, field, code])).toEqual([
      [3, 'tokensPerSecondPerGpu', 'OUT_OF_RANGE'],
      [4, 'interactivity', 'OUT_OF_RANGE'],
      [5, 'measuredAt', 'INVALID_DATE'],
      [6, 'model', 'TOO_LONG'],
      [7, 'tokensPerSecondPerGpu', 'OUT_OF_RANGE'],
    ])
  })

  it('파일을 읽을 때 생긴 행 오류와 값 오류를 행 번호 순서로 합친다', async () => {
    // Arrange
    const { useCase } = createUseCase({
      records: [record({ rowNumber: 5, interactivity: '0' })],
      errors: [{ rowNumber: 3, code: 'COLUMN_COUNT', message: '열 개수가 머리글과 다르다' }],
    })

    // Act
    const result = await useCase.execute('csv')

    // Assert
    expect(result.ok && result.value.errors.map(({ rowNumber }) => rowNumber)).toEqual([3, 5])
  })

  it('하나의 행에 오류가 여러 개이면 모두 반환한다', async () => {
    // Act
    const imported = await importOf([
      record({ rowNumber: 2, hardware: 'H'.repeat(41), source: 'S'.repeat(61) }),
    ])

    // Assert
    expect(imported.errors.map(({ field }) => field)).toEqual(['hardware', 'source'])
  })

  it('지정한 기준정보 릴리스의 가동률을 사용한다', async () => {
    // Arrange
    const release = syntheticRelease({
      releaseId: 'other-release',
      gpuSizing: {
        ...syntheticRelease().gpuSizing,
        utilization: { value: d('0.5') },
      },
    })
    const { useCase } = createUseCase({ records: [record()], errors: [] }, release)

    // Act
    const result = await useCase.execute('csv', 'other-release')

    // Assert
    expect(result.ok && result.value.measurements[0]?.tokensPerGpuPerMonth).toBe('1314000000')
    expect(result.ok && result.value.utilization).toEqual({ value: '0.5' })
  })

  it('파일 구조가 잘못되면 파서의 오류를 실패로 반환한다', async () => {
    // Arrange
    const { useCase, parser } = createUseCase(
      new ApplicationError('INVALID_MEASUREMENT_FILE', '필수 열이 없다', [
        { path: 'measuredAt', code: 'MISSING_COLUMN', message: '측정일 열이 없다' },
      ]),
    )

    // Act
    const result = await useCase.execute('model,hardware')

    // Assert
    expect(parser.texts).toEqual(['model,hardware'])
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INVALID_MEASUREMENT_FILE',
        message: '필수 열이 없다',
        issues: [{ path: 'measuredAt', code: 'MISSING_COLUMN', message: '측정일 열이 없다' }],
      },
    })
  })

  it('없는 기준정보 릴리스를 지정하면 RELEASE_NOT_FOUND로 반환한다', async () => {
    // Arrange
    const { useCase } = createUseCase({ records: [], errors: [] })

    // Act
    const result = await useCase.execute('csv', 'missing-release')

    // Assert
    expect(!result.ok && result.error.code).toBe('RELEASE_NOT_FOUND')
  })
})
