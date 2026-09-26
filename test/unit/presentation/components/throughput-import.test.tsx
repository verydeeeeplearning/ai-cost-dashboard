import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ThroughputInput } from '@/application/dtos/scenario-input'
import type {
  ThroughputImportDto,
  ThroughputMeasurementDto,
} from '@/application/dtos/throughput-import'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import { ThroughputImport } from '@/presentation/components/throughput-import'

const empty: ThroughputImportDto = {
  utilization: { value: '0.75' },
  measurements: [],
  curves: [],
  errors: [],
}

function row(
  rowNumber: number,
  interactivity: string,
  tokensPerGpuPerMonth: string,
): ThroughputMeasurementDto {
  return {
    rowNumber,
    model: 'Llama 4 Scout',
    hardware: 'H100',
    interactivity,
    tokensPerSecondPerGpu: '1000',
    tokensPerGpuPerMonth,
    source: 'InferenceX',
    measuredAt: '2026-09-01',
    evidence: { formulaId: 'capacity.monthly_throughput', inputs: [], assumptions: [] },
  }
}

const curveThroughput: ThroughputInput = {
  tokensPerGpuPerMonth: '3942000000',
  source: 'measured',
  sourceRef: 'InferenceX · Llama 4 Scout · H100',
  measuredAt: '2026-09-01',
  curve: [
    { interactivity: '10', tokensPerGpuPerMonth: '3942000000' },
    { interactivity: '50', tokensPerGpuPerMonth: '1971000000' },
  ],
}

/** 행 3은 더 빠른 응답 속도(행 2)의 처리량이 더 높아 곡선에서 제외한 결과다. */
const withCurve: ThroughputImportDto = {
  utilization: { value: '0.75' },
  measurements: [
    row(2, '50', '1971000000'),
    row(3, '30', '1576800000'),
    row(4, '10', '3942000000'),
  ],
  curves: [
    {
      model: 'Llama 4 Scout',
      hardware: 'H100',
      source: 'InferenceX',
      rowNumbers: [4, 2],
      excludedRowNumbers: [3],
      throughput: curveThroughput,
    },
  ],
  errors: [],
}

async function upload(
  result: Result<ThroughputImportDto>,
  props: { readonly applied?: ThroughputInput } = {},
) {
  const importMeasurements = vi.fn(async () => result)
  const onApply = vi.fn<(throughput: ThroughputInput) => void>()
  render(
    <ThroughputImport
      importMeasurements={importMeasurements}
      onApply={onApply}
      onClear={vi.fn()}
      {...props}
    />,
  )
  await userEvent.upload(
    screen.getByLabelText('측정값 CSV 파일'),
    new File(['csv text'], 'bench.csv', { type: 'text/csv' }),
  )
  return { importMeasurements, onApply }
}

describe('ThroughputImport', () => {
  it('가져오기 유스케이스가 예외를 던지면 읽는 중 상태에 남지 않고 새로 고침을 안내한다', async () => {
    // Arrange
    render(
      <ThroughputImport
        importMeasurements={() => Promise.reject(new Error('결함'))}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )

    // Act
    await userEvent.upload(
      screen.getByLabelText('측정값 CSV 파일'),
      new File(['csv text'], 'bench.csv', { type: 'text/csv' }),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
  })

  it('파일을 읽지 못하면 새로 고침 대신 파일을 다시 고르도록 안내하고 가져오기를 호출하지 않는다', async () => {
    // Arrange
    const importMeasurements = vi.fn(async () => success(empty))
    render(
      <ThroughputImport
        importMeasurements={importMeasurements}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const file = new File(['csv text'], 'bench.csv', { type: 'text/csv' })
    vi.spyOn(file, 'text').mockRejectedValue(new Error('읽기 실패'))

    // Act
    await userEvent.upload(screen.getByLabelText('측정값 CSV 파일'), file)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '파일을 읽지 못했다. 파일을 다시 고른다.',
    )
    expect(importMeasurements).not.toHaveBeenCalled()
  })

  it('파일을 읽지 못한 뒤 안내대로 같은 파일을 다시 고르면 파일을 다시 읽어 결과를 표시한다', async () => {
    // Arrange: 브라우저는 파일 선택이 바뀌지 않으면 change 이벤트를 보내지 않으므로, 읽은 뒤 파일 선택을 비워야 한다.
    const importMeasurements = vi.fn(async () => success(empty))
    render(
      <ThroughputImport
        importMeasurements={importMeasurements}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const input = screen.getByLabelText('측정값 CSV 파일')
    const file = new File(['csv text'], 'bench.csv', { type: 'text/csv' })
    vi.spyOn(file, 'text').mockRejectedValueOnce(new Error('읽기 실패'))
    await userEvent.upload(input, file)
    expect(await screen.findByRole('alert')).toHaveTextContent('파일을 읽지 못했다.')

    // Act
    await userEvent.upload(input, file)

    // Assert
    await waitFor(() => expect(importMeasurements).toHaveBeenCalledWith('csv text'))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('bench.csv')).toBeInTheDocument()
  })

  it('먼저 고른 파일을 늦게 읽지 못해도 나중에 고른 파일의 결과를 읽기 실패로 덮지 않는다', async () => {
    // Arrange
    const importMeasurements = vi.fn(async () => success(empty))
    render(
      <ThroughputImport
        importMeasurements={importMeasurements}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const first = new File(['first'], 'first.csv', { type: 'text/csv' })
    let rejectFirst: (reason: Error) => void = () => undefined
    vi.spyOn(first, 'text').mockReturnValue(
      new Promise<string>((_, reject) => {
        rejectFirst = reject
      }),
    )
    const input = screen.getByLabelText('측정값 CSV 파일')
    await userEvent.upload(input, first)
    await userEvent.upload(input, new File(['second'], 'second.csv', { type: 'text/csv' }))
    await waitFor(() => expect(importMeasurements).toHaveBeenCalledWith('second'))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())

    // Act
    await act(async () => {
      rejectFirst(new Error('읽기 실패'))
      await Promise.resolve()
    })

    // Assert
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(importMeasurements).toHaveBeenCalledTimes(1)
  })

  it('파일을 연달아 고르면 먼저 고른 파일의 늦게 도착한 결과를 표시하지 않는다', async () => {
    // Arrange
    let resolveFirst: (value: Result<ThroughputImportDto>) => void = () => undefined
    const importMeasurements = vi.fn((text: string) =>
      text === 'first'
        ? new Promise<Result<ThroughputImportDto>>((settle) => {
            resolveFirst = settle
          })
        : Promise.resolve(success(empty)),
    )
    render(
      <ThroughputImport
        importMeasurements={importMeasurements}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const input = screen.getByLabelText('측정값 CSV 파일')
    await userEvent.upload(input, new File(['first'], 'first.csv', { type: 'text/csv' }))
    await userEvent.upload(input, new File(['second'], 'second.csv', { type: 'text/csv' }))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())

    // Act
    await act(async () => {
      resolveFirst(failure(new ApplicationError('INVALID_MEASUREMENT_FILE', '첫 파일의 오류')))
      await Promise.resolve()
    })

    // Assert
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('second.csv')).toBeInTheDocument()
  })

  it('파일 선택 버튼과 선택한 파일 이름을 한국어로 표시한다', async () => {
    // Arrange
    render(
      <ThroughputImport
        importMeasurements={vi.fn(async () => success(empty))}
        onApply={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText('파일 선택')).toBeInTheDocument()
    expect(screen.getByText('선택한 파일 없음')).toBeInTheDocument()

    // Act
    await userEvent.upload(
      screen.getByLabelText('측정값 CSV 파일'),
      new File(['csv text'], 'bench.csv', { type: 'text/csv' }),
    )

    // Assert
    expect(await screen.findByText('bench.csv')).toBeInTheDocument()
    expect(screen.queryByText('선택한 파일 없음')).not.toBeInTheDocument()
  })

  it('파일 내용을 읽어 가져오기 유스케이스에 전달하고 가동률 적용 방법을 안내한다', async () => {
    // Act
    const { importMeasurements } = await upload(success(empty))

    // Assert
    expect(importMeasurements).toHaveBeenCalledWith('csv text')
    expect(
      await screen.findByText('GPU당 처리량에 가동률 75%를 적용해 GPU당 월 처리량으로 바꾼다.'),
    ).toBeInTheDocument()
    expect(screen.getByText('가져온 측정값이 없다.')).toBeInTheDocument()
  })

  it('같은 모델, 하드웨어, 출처의 측정값을 곡선 하나로 보여주고 적용 버튼으로 시나리오에 적용한다', async () => {
    // Arrange
    const { onApply } = await upload(success(withCurve))
    const curves = await screen.findByRole('list', { name: '처리량 곡선' })
    const [item] = within(curves).getAllByRole('listitem')

    // Act
    await userEvent.click(
      within(curves).getByRole('button', { name: 'Llama 4 Scout · H100 · InferenceX 곡선 적용' }),
    )

    // Assert
    expect(item).toHaveTextContent('Llama 4 Scout · H100 · InferenceX')
    expect(item).toHaveTextContent('측정점 2개')
    expect(item).toHaveTextContent('제외 1개(3행)')
    expect(item).toHaveTextContent('응답 속도 10~50 토큰/초')
    expect(onApply).toHaveBeenCalledWith(curveThroughput)
  })

  it('적용한 곡선은 적용함으로 표시한다', async () => {
    // Act
    await upload(success(withCurve), { applied: curveThroughput })

    // Assert
    const button = await screen.findByRole('button', {
      name: 'Llama 4 Scout · H100 · InferenceX 곡선 적용',
    })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveTextContent('적용함')
  })

  it('가져온 측정값 표에 곡선 사용 여부를 표시한다', async () => {
    // Act
    await upload(success(withCurve))

    // Assert
    const table = await screen.findByRole('table', { name: '가져온 측정값' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((item) => within(item).getAllByRole('cell').at(-1)?.textContent)).toEqual([
      '사용',
      '제외',
      '사용',
    ])
  })

  it('열 개수 오류처럼 필드가 없는 행 오류는 행 번호와 사유만 보여준다', async () => {
    // Act
    await upload(
      success({
        ...empty,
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
