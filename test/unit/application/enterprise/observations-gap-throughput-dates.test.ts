import { describe, expect, it } from 'vitest'
import { ImportThroughputMeasurements } from '@/application/use-cases/import-throughput-measurements'
import { ThroughputCsvParser } from '@/infrastructure/import/throughput-csv-parser'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

// 공개 고정 기준정보는 번들 원문을 사용한다. 측정 CSV는 공개 성능 자료를 대신하지 않는 합성 사내 입력이다.
const unit = new ImportThroughputMeasurements({
  referenceData: new JsonReferenceDataRepository([release], release.releaseId),
  parser: new ThroughputCsvParser(),
})
const header = 'model,hardware,interactivity,tokens_per_second_per_gpu,source,measured_at'
const row = (date: string, response = '50', throughput = '1000') =>
  [
    'synthetic-test-model',
    'synthetic-test-gpu',
    response,
    throughput,
    'synthetic-inhouse-mock',
    date,
  ].join(',')
async function imported(rows: readonly string[]) {
  const result = await unit.execute([header, ...rows].join('\n'))
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}
describe('observations-gap: 실제 처리량 CSV parser의 윤년·최신 관측일', () => {
  it.each(['2024-02-29', '2000-02-29'])(
    '윤년 %s를 실제 parser와 application에서 허용한다',
    async (date) => {
      const result = await imported([row(date)])
      expect(result.errors).toEqual([])
      expect(result.measurements).toHaveLength(1)
      expect(result.curves[0]?.throughput).toMatchObject({ source: 'measured', measuredAt: date })
    },
  )
  it.each(['2100-02-29', '2026-13-01', '2026-00-01'])(
    '없는 달력 날짜 %s는 행 오류이며 곡선을 만들지 않는다',
    async (date) => {
      const result = await imported([row(date)])
      expect(result.measurements).toEqual([])
      expect(result.curves).toEqual([])
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          rowNumber: 2,
          field: 'measuredAt',
          code: 'INVALID_DATE',
        }),
      )
    },
  )
  it('느린 응답 측정이 더 나중이면 frontier의 최신 관측일을 갱신한다', async () => {
    const result = await imported([row('2026-08-01', '10', '2000'), row('2026-09-01')])
    expect(result.errors).toEqual([])
    expect(result.curves[0]).toMatchObject({
      rowNumbers: [2, 3],
      throughput: { measuredAt: '2026-09-01' },
    })
  })
  it('CSV 날짜 형식 오류는 parser 단계에서 행 오류로 보존한다', async () => {
    const result = await imported([row('2026/09/01')])
    expect(result.measurements).toEqual([])
    expect(result.errors).toContainEqual(
      expect.objectContaining({ rowNumber: 2, field: 'measuredAt', code: 'INVALID_DATE' }),
    )
  })
})
