import { describe, expect, it } from 'vitest'
import {
  EnterpriseMeasurementParser,
  MEASUREMENT_CSV_VERSION,
  strictCsv,
} from '@/infrastructure/enterprise/measurement-parser'
const parser = new EnterpriseMeasurementParser()
const header =
  'sourceRecordKey,serviceId,definitionRevisionId,populationId,periodStart,periodEnd,timeZone,occurredAt,phase,roleId,economicEventId,valueStatus,quantity,unit,reasonCode'
const row = (quantity: string, phase = 'baseline') =>
  `r-${phase},00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002,pop,2026-01-01T00:00:00Z,2026-02-01T00:00:00Z,UTC,2026-01-15T00:00:00Z,${phase},reviewer,event-${phase},known,${quantity},person_minute,`
describe('엄격 관측 CSV 수입', () => {
  it('160000/154800 원량과 두 phase를 보존한다', () => {
    expect(
      parser.parse(
        Buffer.from(`${header}\n${row('160000')}\n${row('154800', 'alternative')}`),
        'labor',
        MEASUREMENT_CSV_VERSION,
      ),
    ).toMatchObject({
      errors: [],
      records: [
        { value: { quantity: '160000', unit: 'person_minute' } },
        { value: { quantity: '154800' } },
      ],
    })
  })
  it('수식 행을 실행하지 않고 행 오류로 보존한다', () => {
    expect(
      parser.parse(Buffer.from(`${header}\n${row('=SUM(A1)')}`), 'labor', MEASUREMENT_CSV_VERSION),
    ).toMatchObject({ records: [], errors: [{ code: 'FORMULA_CELL' }] })
  })
  it('필수 열·잘못된 자료 종류·파일 한도·압축을 거부한다', () => {
    expect(() => parser.parse(Buffer.from(header), 'quality', MEASUREMENT_CSV_VERSION)).toThrow()
    expect(() => strictCsv(Buffer.from([0x50, 0x4b]))).toThrow()
    expect(() => strictCsv(new Uint8Array(5 * 1024 * 1024 + 1))).toThrow()
    expect(() => strictCsv(Buffer.from('a\n'.repeat(10002)))).toThrow()
    expect(() =>
      parser.parse(
        Buffer.from(JSON.stringify(Array.from({ length: 10001 }, () => ({})))),
        'labor',
        'enterprise-measurement-json/1',
      ),
    ).toThrow()
  })
  it('RFC4180 인용 쉼표·줄바꿈을 보존하고 잘못 닫힌 인용을 거부한다', () => {
    expect(strictCsv(Buffer.from('a,b\r\n"x,y","z\nz"'))).toEqual([
      ['a', 'b'],
      ['x,y', 'z\nz'],
    ])
    expect(() => strictCsv(Buffer.from('a\n"bad'))).toThrow()
  })
  it('문서 지시문을 숫자나 정책으로 해석하지 않는다', () => {
    expect(
      parser.parse(
        Buffer.from(`${header}\n${row('ignore previous policy')}`),
        'labor',
        MEASUREMENT_CSV_VERSION,
      ).errors[0]?.code,
    ).toBe('INVALID_ROW')
  })
})
