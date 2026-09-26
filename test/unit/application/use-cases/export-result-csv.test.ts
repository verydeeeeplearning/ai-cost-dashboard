import { describe, expect, it } from 'vitest'
import type { ExportTable, ExportedFile, ResultExporter } from '@/application/ports/result-exporter'
import { ExportResultCsv, EXPORT_COLUMNS } from '@/application/use-cases/export-result-csv'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
  withParticipation,
} from '../../../support/application'

class CapturingExporter implements ResultExporter {
  table: ExportTable | undefined

  exportTable(table: ExportTable, baseName: string): ExportedFile {
    this.table = table
    return { fileName: `${baseName}.csv`, mimeType: 'text/csv', content: 'csv' }
  }
}

async function exportOf(
  scenario = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const exporter = new CapturingExporter()
  const useCase = new ExportResultCsv({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
    exporter,
  })
  const result = await useCase.execute(scenario)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return { file: result.value, table: exporter.table }
}

describe('ExportResultCsv', () => {
  it('업무, 배포 방식, 기간, 상태, 금액, 통화, 사유, 기준정보 버전, 계산 실행 ID 열을 포함한다', async () => {
    // Act
    const { table } = await exportOf()

    // Assert
    expect(table?.columns).toEqual([
      '업무',
      '배포 방식',
      '기간',
      '상태',
      '금액',
      '통화',
      '사유',
      '기준정보 버전',
      '계산 실행 ID',
    ])
    expect(EXPORT_COLUMNS).toEqual(table?.columns)
  })

  it('선택 조합의 업무별·기간별 금액과 기간 합계, 누적 합계를 행으로 내보낸다', async () => {
    // Act
    const { table } = await exportOf()

    // Assert
    const rows = table?.rows ?? []
    expect(rows.map((row) => [row[0], row[1], row[2], row[3], row[4], row[5]])).toEqual([
      ['업무 chat', 'API api-basic', '1년차', 'calculated', '3600', 'USD'],
      ['업무 analysis', 'GPU 임대', '1년차', 'calculated', '8760', 'USD'],
      ['업무 agent', 'API api-flagship', '1년차', 'calculated', '2400', 'USD'],
      ['선택 조합 합계', '', '1년차', 'calculated', '14760', 'USD'],
      ['업무 chat', 'API api-basic', '2년차', 'calculated', '7200', 'USD'],
      ['업무 analysis', 'GPU 임대', '2년차', 'calculated', '8760', 'USD'],
      ['업무 agent', 'API api-flagship', '2년차', 'calculated', '4800', 'USD'],
      ['선택 조합 합계', '', '2년차', 'calculated', '20760', 'USD'],
      ['선택 조합 누적 합계', '', '1년차~2년차', 'calculated', '35520', 'USD'],
    ])
    expect(new Set(rows.map((row) => row[7]))).toEqual(new Set(['synthetic-release']))
    expect(new Set(rows.map((row) => row[8])).size).toBe(1)
  })

  it('미산정 금액은 0이 아니라 빈 칸으로 내보내고 사유를 기록한다', async () => {
    // Act
    const { table } = await exportOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    const analysis = table?.rows.find((row) => row[0] === '업무 analysis')
    expect(analysis?.slice(3, 7)).toEqual(['unknown', '', '', 'MISSING_PRICE(pricePerGpu)'])
    const total = table?.rows.find((row) => row[0] === '선택 조합 합계')
    expect(total?.slice(3, 7)).toEqual(['unknown', '', '', 'MISSING_PRICE(pricePerGpu)'])
  })

  it('파일 이름에 계산 실행 ID를 포함한다', async () => {
    // Act
    const { file, table } = await exportOf()

    // Assert
    expect(file.fileName).toBe(`ai-cost-${table?.rows[0]?.[8]}.csv`)
  })

  it('적용 불가 금액은 빈 칸으로 내보내고 사유 코드를 기록한다', async () => {
    // Act
    const { table } = await exportOf(
      withParticipation(syntheticScenario(), { analysis: { Y1: '0', Y2: '0' } }),
    )

    // Assert
    const analysis = table?.rows.find((row) => row[0] === '업무 analysis')
    expect(analysis?.slice(3, 7)).toEqual(['not_applicable', '', '', 'ZERO_ALLOCATION_WEIGHT'])
  })

  it('기간이 하나이면 누적 합계의 기간은 그 기간 이름이다', async () => {
    // Arrange
    const firstPeriodOnly = <T>(rates: Readonly<Record<string, T>> = {}) =>
      Object.fromEntries(Object.entries(rates).filter(([periodId]) => periodId === 'Y1'))
    const base = syntheticRelease()
    const release = syntheticRelease({
      periods: base.periods.slice(0, 1),
      workloads: base.workloads.map((workload) =>
        'participationRates' in workload
          ? { ...workload, participationRates: firstPeriodOnly(workload.participationRates) }
          : workload,
      ),
    })
    const scenario = syntheticScenario({
      periods: [{ periodId: 'Y1', employees: '1000' }],
      workloads: syntheticScenario().workloads.map((workload) => ({
        ...workload,
        participationRates: firstPeriodOnly(workload.participationRates),
      })),
    })

    // Act
    const { table } = await exportOf(scenario, release)

    // Assert
    expect(table?.rows.at(-1)?.slice(0, 5)).toEqual([
      '선택 조합 누적 합계',
      '',
      '1년차',
      'calculated',
      '14760',
    ])
  })
})

describe('ExportResultCsv 표시 통화', () => {
  it('원화로 표시하면 금액과 통화 열을 화면과 같은 표시 통화로 내보낸다', async () => {
    // Act
    const { table } = await exportOf(syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(table?.rows.at(-1)?.slice(0, 6)).toEqual([
      '선택 조합 누적 합계',
      '',
      '1년차~2년차',
      'calculated',
      '46176000',
      'KRW',
    ])
  })
})
