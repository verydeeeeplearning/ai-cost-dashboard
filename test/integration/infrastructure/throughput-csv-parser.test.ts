import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { ThroughputCsvParser } from '@/infrastructure/import/throughput-csv-parser'
import { captureError } from '../../support/capture-error'

const parser = new ThroughputCsvParser()

const HEADER = 'model,hardware,interactivity,tokens_per_second_per_gpu,source,measured_at'

function fileError(text: string) {
  const error = captureError(() => parser.parse(text))
  expect(error).toBeInstanceOf(ApplicationError)
  expect((error as ApplicationError).code).toBe('INVALID_MEASUREMENT_FILE')
  return error as ApplicationError
}

describe('ThroughputCsvParser', () => {
  it('모델, 하드웨어, 응답 속도, GPU당 처리량, 출처, 측정일 열을 읽고 값의 앞뒤 공백을 지운다', () => {
    // Act
    const parsed = parser.parse(
      [HEADER, ' Llama 4 Scout , H100 , 50 , 1000 , InferenceX , 2026-09-01 '].join('\n'),
    )

    // Assert
    expect(parsed).toEqual({
      records: [
        {
          rowNumber: 2,
          model: 'Llama 4 Scout',
          hardware: 'H100',
          interactivity: '50',
          tokensPerSecondPerGpu: '1000',
          source: 'InferenceX',
          measuredAt: '2026-09-01',
        },
      ],
      errors: [],
    })
  })

  it('한국어 머리글을 읽고 열 순서와 추가 열에 영향을 받지 않는다', () => {
    // Act
    const parsed = parser.parse(
      [
        '측정일,출처,메모,GPU당 처리량,응답 속도,하드웨어,모델',
        '2026-09-01,InferenceX,참고,1200.5,30,B200,Qwen3.6',
      ].join('\n'),
    )

    // Assert
    expect(parsed.records).toEqual([
      {
        rowNumber: 2,
        model: 'Qwen3.6',
        hardware: 'B200',
        interactivity: '30',
        tokensPerSecondPerGpu: '1200.5',
        source: 'InferenceX',
        measuredAt: '2026-09-01',
      },
    ])
  })

  it('따옴표로 감싼 값의 쉼표, 줄바꿈, 이중 따옴표와 CRLF 줄 끝, BOM을 처리한다', () => {
    // Act
    const parsed = parser.parse(
      `﻿${HEADER}\r\n"Llama 4, Scout","H100 ""SXM""",50,1000,"Inference\nX",2026-09-01\r\n`,
    )

    // Assert
    expect(parsed.errors).toEqual([])
    expect(parsed.records[0]).toMatchObject({
      model: 'Llama 4, Scout',
      hardware: 'H100 "SXM"',
      source: 'Inference\nX',
    })
  })

  it('빈 행은 건너뛰고 행 번호는 스프레드시트의 행 번호와 맞춘다', () => {
    // Act
    const parsed = parser.parse(
      [HEADER, 'A,H100,50,1000,S,2026-09-01', '', 'B,H100,50,1000,S,2026-09-01', ''].join('\n'),
    )

    // Assert
    expect(parsed.records.map(({ rowNumber, model }) => [rowNumber, model])).toEqual([
      [2, 'A'],
      [4, 'B'],
    ])
  })

  it('잘못된 행은 행 번호와 함께 오류로 반환하고 나머지 행은 읽는다', () => {
    // Act
    const parsed = parser.parse(
      [
        HEADER,
        'A,H100,50,1000,S,2026-09-01',
        'B,H100,50,1000,S',
        ',H100,50,1000,S,2026-09-01',
        'C,H100,50,"1,000",S,2026-09-01',
        'D,H100,fast,1000,S,2026/09/01',
      ].join('\n'),
    )

    // Assert
    expect(parsed.records.map(({ model }) => model)).toEqual(['A'])
    expect(parsed.errors.map(({ rowNumber, field, code }) => [rowNumber, field, code])).toEqual([
      [3, undefined, 'COLUMN_COUNT'],
      [4, 'model', 'EMPTY'],
      [5, 'tokensPerSecondPerGpu', 'INVALID_DECIMAL'],
      [6, 'interactivity', 'INVALID_DECIMAL'],
      [6, 'measuredAt', 'INVALID_DATE'],
    ])
    expect(parsed.errors.every(({ message }) => message.length > 0)).toBe(true)
  })

  it('머리글만 있으면 읽은 행이 없다', () => {
    expect(parser.parse(`${HEADER}\n`)).toEqual({ records: [], errors: [] })
  })

  it('빈 파일은 INVALID_MEASUREMENT_FILE로 거부한다', () => {
    expect(fileError(' \n\n').issues.map(({ code }) => code)).toEqual(['EMPTY_FILE'])
  })

  it('필수 열이 없으면 없는 열마다 오류를 반환한다', () => {
    // Act
    const error = fileError('model,hardware,source\nA,H100,S')

    // Assert
    expect(error.issues.map(({ path, code }) => [path, code])).toEqual([
      ['interactivity', 'MISSING_COLUMN'],
      ['tokensPerSecondPerGpu', 'MISSING_COLUMN'],
      ['measuredAt', 'MISSING_COLUMN'],
    ])
  })

  it('같은 열이 두 번 있으면 거부한다', () => {
    // Act
    const error = fileError(`${HEADER},모델\nA,H100,50,1000,S,2026-09-01,B`)

    // Assert
    expect(error.issues.map(({ path, code }) => [path, code])).toEqual([
      ['model', 'DUPLICATE_COLUMN'],
    ])
  })

  it('닫히지 않은 따옴표가 있으면 이후 행을 읽을 수 없으므로 거부한다', () => {
    // Act
    const error = fileError(`${HEADER}\n"A,H100,50,1000,S,2026-09-01`)

    // Assert
    expect(error.issues.map(({ path, code }) => [path, code])).toEqual([
      ['row.2', 'UNTERMINATED_QUOTE'],
    ])
  })

  it('행이 1,000개를 넘으면 거부한다', () => {
    // Arrange
    const rows = Array.from({ length: 1001 }, () => 'A,H100,50,1000,S,2026-09-01')

    // Act
    const error = fileError([HEADER, ...rows].join('\n'))

    // Assert
    expect(error.issues.map(({ code }) => code)).toEqual(['TOO_MANY_ROWS'])
  })

  it('1MB를 넘는 파일은 거부한다', () => {
    // Act
    const error = fileError(`${HEADER}\n${'x'.repeat(1_000_001)}`)

    // Assert
    expect(error.issues.map(({ code }) => code)).toEqual(['FILE_TOO_LARGE'])
  })
})
