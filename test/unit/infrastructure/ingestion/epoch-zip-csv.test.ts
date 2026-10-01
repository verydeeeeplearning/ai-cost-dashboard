import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCsv, parseCsvRecords } from '@/infrastructure/ingestion/epoch/csv'
import { readZipEntries, ZipFormatError } from '@/infrastructure/ingestion/epoch/zip-reader'

const SAMPLE = new Uint8Array(readFileSync('test/support/epoch/benchmark-data-sample.zip'))
const ECI = 'epoch_capabilities_index/eci_scores.csv'
const PROCESSED = 'epoch_capabilities_index/processed_data_for_eci.csv'

describe('readZipEntries', () => {
  it('중앙 디렉터리 항목 수가 한도를 넘으면 압축을 해제하기 전에 거부한다', () => {
    const archive = SAMPLE.slice()
    const view = new DataView(archive.buffer)
    view.setUint16(archive.length - 22 + 10, 1025, true)
    expect(() => readZipEntries(archive, [ECI])).toThrow('항목 수')
  })
  it('압축 파일에서 지정한 항목을 저장 방식과 deflate 방식 모두 UTF-8 문자열로 읽는다', () => {
    // Act
    const entries = readZipEntries(SAMPLE, [ECI, PROCESSED, 'README.md'])

    // Assert
    expect(entries.get('README.md')).toBe('Epoch AI sample\n')
    expect(entries.get(ECI)?.startsWith('Model,Display name,eci,')).toBe(true)
    expect(entries.get(PROCESSED)?.startsWith('model_id,benchmark_id,performance,')).toBe(true)
  })

  it('지정한 항목이 없으면, 항목 이름을 포함한 오류로 거부한다', () => {
    expect(() => readZipEntries(SAMPLE, ['missing.csv'])).toThrow(ZipFormatError)
    expect(() => readZipEntries(SAMPLE, ['missing.csv'])).toThrow('missing.csv')
  })

  it('중앙 디렉터리가 없거나 잘린 파일을 오류로 거부한다', () => {
    expect(() => readZipEntries(SAMPLE.slice(0, SAMPLE.length - 30), [ECI])).toThrow(ZipFormatError)
    expect(() => readZipEntries(new TextEncoder().encode('not a zip'), [ECI])).toThrow(
      ZipFormatError,
    )
  })

  it('항목의 압축 해제 크기가 한도를 넘으면 거부한다', () => {
    expect(() => readZipEntries(SAMPLE, [PROCESSED], { maxEntryBytes: 100 })).toThrow('크기 한도')
  })
})

describe('parseCsv', () => {
  it('따옴표 안의 쉼표, 줄바꿈, 이중 따옴표를 하나의 필드로 읽고, CRLF 줄바꿈과 마지막 빈 줄을 처리한다', () => {
    // Act
    const rows = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line\nbreak",\r\n')

    // Assert
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['2', 'line\nbreak', ''],
    ])
  })

  it('닫히지 않은 따옴표를 오류로 거부한다', () => {
    expect(() => parseCsv('a,b\n1,"open\n')).toThrow('따옴표')
  })
})

describe('parseCsvRecords', () => {
  it('첫 행을 열 이름으로 사용해 행을 객체로 바꾸고, 열 수가 다른 행을 거부한다', () => {
    expect(parseCsvRecords('Model,eci\nKimi K2.5,148.05\n')).toEqual([
      { Model: 'Kimi K2.5', eci: '148.05' },
    ])
    expect(() => parseCsvRecords('Model,eci\nKimi K2.5\n')).toThrow('2번째 행')
  })
})
