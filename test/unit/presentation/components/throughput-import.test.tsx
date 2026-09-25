import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ThroughputImportDto } from '@/application/dtos/throughput-import'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import { ThroughputImport } from '@/presentation/components/throughput-import'

async function upload(result: Result<ThroughputImportDto>) {
  const importMeasurements = vi.fn(async () => result)
  render(
    <ThroughputImport
      importMeasurements={importMeasurements}
      onApply={vi.fn()}
      onClear={vi.fn()}
    />,
  )
  await userEvent.upload(
    screen.getByLabelText('측정값 CSV 파일'),
    new File(['csv text'], 'bench.csv', { type: 'text/csv' }),
  )
  return importMeasurements
}

describe('ThroughputImport', () => {
  it('파일 내용을 읽어 가져오기 유스케이스에 전달하고 가동률 적용 방법을 안내한다', async () => {
    // Act
    const importMeasurements = await upload(
      success({ utilization: { value: '0.75' }, measurements: [], errors: [] }),
    )

    // Assert
    expect(importMeasurements).toHaveBeenCalledWith('csv text')
    expect(
      await screen.findByText('GPU당 처리량에 가동률 75%를 적용해 GPU당 월 처리량으로 바꾼다.'),
    ).toBeInTheDocument()
    expect(screen.getByText('가져온 측정값이 없다.')).toBeInTheDocument()
  })

  it('열 개수 오류처럼 필드가 없는 행 오류는 행 번호와 사유만 보여준다', async () => {
    // Act
    await upload(
      success({
        utilization: { value: '0.75' },
        measurements: [],
        errors: [
          { rowNumber: 4, code: 'COLUMN_COUNT', message: '열 개수(5)가 머리글(6)과 다르다' },
        ],
      }),
    )

    // Assert
    expect(await screen.findByRole('list', { name: '가져오지 못한 행' })).toHaveTextContent(
      '4행: 열 개수(5)가 머리글(6)과 다르다',
    )
  })

  it.each([
    [[{ path: 'model', code: 'DUPLICATE_COLUMN', message: '' }], '모델 열이 두 번 이상 있다'],
    [
      [{ path: 'row.7', code: 'UNTERMINATED_QUOTE', message: '' }],
      '7행에 닫히지 않은 따옴표가 있다',
    ],
    [[{ path: 'file', code: 'EMPTY_FILE', message: '' }], '머리글과 측정값이 없다'],
    [[{ path: 'file', code: 'OTHER', message: '다른 사유' }], '다른 사유'],
    [[], '처리량 측정값 파일을 읽을 수 없다.'],
  ])('파일 오류 %j를 화면 문구로 알린다', async (issues, expected) => {
    // Act
    await upload(
      failure(
        new ApplicationError(
          'INVALID_MEASUREMENT_FILE',
          '처리량 측정값 파일을 읽을 수 없다.',
          issues,
        ),
      ),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(expected)
  })
})
