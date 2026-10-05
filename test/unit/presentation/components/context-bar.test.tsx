import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { PriceImpactDto } from '@/application/dtos/price-impact'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { failure, ApplicationError, success, type Result } from '@/application/errors'
import type { ExportTable, ExportedFile } from '@/application/ports/result-exporter'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import { ScenarioContext } from '@/presentation/components/platform/scenario-context'
import { platformProjectViews } from '../../../support/platform-project-views'
import type { ScenarioLoadState } from '@/presentation/state/scenario-store'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  FakeScenarioRepository,
  syntheticScenario,
  taskScenario,
  twoSetRepository,
} from '../../../support/application'
import { libraryServices, mixFixture, savedEntry } from '../../../support/presentation'

function services(
  referenceData: FakeReferenceDataRepository = new FakeReferenceDataRepository(),
): ContextBarServices {
  const dependencies = { referenceData, hasher: new FakeHasher() }
  const calculate = new CalculateScenario(dependencies)
  const exportCsv = new ExportResultCsv({
    ...dependencies,
    exporter: {
      exportTable: (table: ExportTable, baseName: string): ExportedFile => ({
        fileName: `${baseName}.csv`,
        mimeType: 'text/csv',
        content: table.columns.join(','),
      }),
    },
  })
  return {
    calculateScenario: (input) => calculate.execute(input),
    exportCsv: (input) => exportCsv.execute(input),
    switchWorkloadSet: async () => success(syntheticScenario()),
  }
}

const ready = (scenario: ScenarioInput = syntheticScenario()): ScenarioLoadState => ({
  status: 'ready',
  scenario,
})

function renderBar(
  state: ScenarioLoadState = ready(),
  overrides: Partial<Parameters<typeof ContextBar>[0]> = {},
) {
  const download = vi.fn()
  const buildShareUrl = vi.fn(() => 'https://example.test/?s=shared')
  const props = { state, services: services(), buildShareUrl, download, ...overrides }
  const view = render(<ContextBar {...props} />)
  return { download, buildShareUrl, services: props.services, unmount: view.unmount }
}

const bar = () => screen.getByRole('banner', { name: '시나리오 정보' })

const sharedServices = services()

/** 앱의 시나리오 저장소처럼 바뀐 시나리오를 다시 문맥 막대에 전달하는 부모다. */
function StatefulBar({
  initial,
  onChange,
}: {
  readonly initial: ScenarioInput
  readonly onChange: (scenario: ScenarioInput) => void
}) {
  const [scenario, setScenario] = useState(initial)
  return (
    <ContextBar
      state={ready(scenario)}
      services={sharedServices}
      buildShareUrl={() => 'https://example.test/?s=shared'}
      download={() => undefined}
      onScenarioChange={(next) => {
        setScenario(next)
        onChange(next)
      }}
    />
  )
}

/** 문맥 막대의 항목 이름에 대응하는 값을 읽는다. */
function fact(label: string): string | null | undefined {
  const term = within(bar()).getByText(label, { selector: 'dt' })
  return term.nextElementSibling?.textContent
}

/** 환율 입력 칸 옆 표시의 현재 문구와 겹쳐 둔 모든 문구다. 현재 문구가 아닌 문구는 CSS로 숨긴다. */
function rateTag(): { readonly current: string | undefined; readonly labels: string[] } {
  const labels = Array.from(bar().querySelectorAll('[data-rate-label]'))
  return {
    current:
      labels.find((label) => label.getAttribute('data-current') === 'true')?.textContent ??
      undefined,
    labels: labels.map((label) => label.textContent ?? ''),
  }
}

describe('ContextBar', () => {
  it.each(['방문자', '로그인 사용자', '저장한 개정본'] as const)(
    '%s의 서버 저장 작업을 브라우저 저장 작업과 함께 표시한다',
    async (kind) => {
      const f = await platformProjectViews()
      renderBar(ready(), {
        library: { services: libraryServices(new FakeScenarioRepository()), onLoad: vi.fn() },
        platform: {
          render: (record) =>
            kind === '저장한 개정본' ? (
              <ScenarioContext
                revision={f.revision}
                dirty={false}
                canWrite
                saving={false}
                failed={false}
                clientKey={record?.calculationKey}
                clientEngine={record?.engineVersion}
                onSave={vi.fn()}
              />
            ) : (
              <button type="button">프로젝트에 저장</button>
            ),
        },
      })
      expect(within(bar()).getByRole('button', { name: '브라우저 저장·불러오기' })).toBeVisible()
      if (kind === '저장한 개정본') {
        expect(within(bar()).getByText('저장됨', { exact: true })).toBeVisible()
        expect(within(bar()).getByRole('button', { name: '새 개정본 저장' })).toBeDisabled()
      } else expect(within(bar()).getByRole('button', { name: '프로젝트에 저장' })).toBeVisible()
    },
  )
  it('지금 보는 기준과 저장·공유 행동을 별도 묶음으로 표시한다', async () => {
    // Arrange
    renderBar()

    // Act
    const basis = screen.getByTestId('context-basis')
    const actions = screen.getByTestId('context-actions')

    // Assert
    expect(await within(basis).findByText('단가 조건')).toBeVisible()
    expect(within(actions).getByRole('button', { name: '공유 링크 만들기' })).toBeVisible()
    expect(basis).not.toContainElement(
      within(actions).getByRole('button', { name: '공유 링크 만들기' }),
    )
  })
  it('저장·공유 행동, 프로젝트 저장, 계정 영역을 막대 끝의 한 묶음에 두고, 계정 영역을 묶음의 마지막에 둔다', () => {
    // Arrange
    renderBar(ready(), {
      accountArea: <button type="button">로그인</button>,
      platform: { render: () => <button type="button">프로젝트에 저장</button> },
    })

    // Act
    const trail = screen.getByTestId('context-trail')
    const elements = [...trail.querySelectorAll('button')].map((button) => button.textContent)

    // Assert
    expect(bar().lastElementChild).toBe(trail)
    expect(trail).toContainElement(screen.getByTestId('context-actions'))
    expect(trail.lastElementChild).toBe(screen.getByTestId('account-area'))
    expect(elements.indexOf('로그인')).toBeGreaterThan(elements.indexOf('프로젝트에 저장'))
  })
  it('시나리오를 준비하기 전에도 기준 묶음에 현재 초안 상태를 표시한다', () => {
    renderBar({ status: 'loading' })
    expect(screen.getByTestId('context-basis')).toBeVisible()
  })
  it('계정 영역을 전달받으면, 시나리오 준비 상태와 관계없이 표시한다', () => {
    renderBar({ status: 'loading' }, { accountArea: <button type="button">로그인</button> })
    expect(within(bar()).getByRole('button', { name: '로그인' })).toBeInTheDocument()
  })

  it('기준정보 버전, 가격 기준, 검증 상태, 단가 조건, 통화, 계산 실행 ID를 표시한다', async () => {
    // Arrange
    const { overview } = await mixFixture()

    // Act
    renderBar()

    // Assert
    expect(await within(bar()).findByText(overview.record.runId)).toBeInTheDocument()
    expect(fact('기준정보')).toBe('합성 기준정보')
    expect(fact('가격 기준')).toBe('2026-06 · 검증 전')
    expect(fact('단가 조건')).toBe('1년 예약')
    expect(within(bar()).getByRole('combobox', { name: '표시 통화' })).toHaveValue('USD')
    expect(fact('계산 실행')).toBe(overview.record.runId)
  })

  it.each<[string, ScenarioLoadState, string]>([
    ['불러오는 중', { status: 'loading' }, '시나리오를 불러오는 중이다.'],
    [
      '복원 오류',
      {
        status: 'error',
        error: { code: 'SHARE_STATE_INVALID', message: '해석할 수 없다', issues: [] },
      },
      '시나리오를 준비하지 못했다.',
    ],
  ])('시나리오가 준비되지 않으면(%s) 자리 표시만 보여준다', (_name, state, text) => {
    // Act
    const { services: used } = renderBar(state, {
      services: { calculateScenario: vi.fn(), exportCsv: vi.fn(), switchWorkloadSet: vi.fn() },
    })

    // Assert
    expect(bar()).toHaveTextContent(text)
    expect(within(bar()).queryAllByRole('button')).toHaveLength(0)
    expect(used.calculateScenario).not.toHaveBeenCalled()
  })

  it('계산이 끝나기 전에는 계산 실행 ID 자리에 계산 중임을 표시한다', () => {
    // Act
    renderBar(ready(), {
      services: {
        calculateScenario: () => new Promise<Result<ScenarioOverviewDto>>(() => {}),
        exportCsv: vi.fn(),
        switchWorkloadSet: vi.fn(),
      },
    })

    // Assert
    expect(fact('계산 실행')).toBe('계산하는 중')
    expect(fact('단가 조건')).toBe('1년 예약')
  })

  it('시나리오를 계산할 수 없으면 계산 실행 ID 대신 사유를 표시한다', async () => {
    // Act
    renderBar(ready(), {
      services: {
        calculateScenario: async () =>
          failure(new ApplicationError('INVALID_SCENARIO', '입력 오류가 있다')),
        exportCsv: vi.fn(),
        switchWorkloadSet: vi.fn(),
      },
    })

    // Assert
    await waitFor(() => expect(fact('계산 실행')).toBe('계산할 수 없음(INVALID_SCENARIO)'))
  })

  it('계산 유스케이스가 예외를 던지면 계산하는 중 상태에 남지 않고 사유를 표시한다', async () => {
    // Act
    renderBar(ready(), {
      services: {
        calculateScenario: () => Promise.reject(new Error('결함')),
        exportCsv: vi.fn(),
        switchWorkloadSet: vi.fn(),
      },
    })

    // Assert
    await waitFor(() => expect(fact('계산 실행')).toBe('계산할 수 없음(UNEXPECTED_ERROR)'))
  })

  it('공유 링크를 만들어 복사하고 링크를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { buildShareUrl } = renderBar({
      status: 'ready',
      scenario: syntheticScenario(),
      viewMode: 'presentation',
    })

    // Act
    await user.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Assert
    expect(buildShareUrl).toHaveBeenCalledWith(syntheticScenario(), { viewMode: 'presentation' })
    expect(screen.getByRole('textbox', { name: '공유 링크' })).toHaveValue(
      'https://example.test/?s=shared',
    )
    expect(await screen.findByText('공유 링크를 복사했다.')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe('https://example.test/?s=shared')
  })

  it('공유 링크 창은 닫기 버튼과 Escape 키로 닫는다', async () => {
    // Arrange
    const user = userEvent.setup()
    renderBar()
    await user.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Act
    await user.click(screen.getByRole('button', { name: '공유 링크 닫기' }))
    await user.click(screen.getByRole('button', { name: '공유 링크 만들기' }))
    await user.keyboard('{Escape}')

    // Assert
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '공유 링크 만들기' })).toHaveFocus()
  })

  it('공유 링크를 만들 수 없으면 사유를 알린다', async () => {
    // Arrange
    renderBar(ready(), {
      buildShareUrl: () => {
        throw new Error('too long')
      },
    })

    // Act
    await userEvent.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Assert
    expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
      '공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.',
    )
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).not.toBeInTheDocument()
  })

  it('공유 링크가 길이 한도를 넘으면, 시나리오를 저장한 뒤 공유하도록 안내한다', async () => {
    // Arrange
    renderBar(ready(), {
      buildShareUrl: () => {
        throw new ApplicationError('SHARE_STATE_TOO_LONG', '공유 문자열이 길이 한도를 넘었다.')
      },
    })

    // Act
    await userEvent.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Assert
    expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
      '공유 링크가 주소 길이 한도를 넘는다. 시나리오를 저장한 뒤 저장한 시나리오를 공유한다.',
    )
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).not.toBeInTheDocument()
  })

  it('내부 근거의 공개 차단 사유를 주소 길이 안내로 바꾸지 않는다', async () => {
    renderBar(ready(), {
      buildShareUrl: async () => {
        throw new ApplicationError(
          'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED',
          '내부 성능 근거는 공개 주소로 공유할 수 없다.',
        )
      },
    })
    await userEvent.click(screen.getByRole('button', { name: '공유 링크 만들기' }))
    expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
      '내부 성능 근거는 공개 주소로 공유할 수 없다.',
    )
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).not.toBeInTheDocument()
  })

  it('작업 알림은 막대 아래 화면을 가리므로 8초 동안 표시한 뒤 지운다', () => {
    vi.useFakeTimers()
    try {
      // Arrange
      renderBar(ready(), {
        buildShareUrl: () => {
          throw new Error('too long')
        },
      })
      const status = screen.getByRole('status', { name: '작업 상태' })

      // Act
      fireEvent.click(screen.getByRole('button', { name: '공유 링크 만들기' }))
      act(() => {
        vi.advanceTimersByTime(7999)
      })

      // Assert
      expect(status).toHaveTextContent('공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.')

      // Act
      act(() => {
        vi.advanceTimersByTime(1)
      })

      // Assert
      expect(status).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })

  it('같은 작업 알림을 다시 표시하면 8초를 새로 세고, 화면 낭독기가 다시 읽도록 알림 요소를 새로 만든다', () => {
    vi.useFakeTimers()
    try {
      // Arrange
      renderBar(ready(), {
        buildShareUrl: () => {
          throw new Error('too long')
        },
      })
      const status = screen.getByRole('status', { name: '작업 상태' })
      const share = screen.getByRole('button', { name: '공유 링크 만들기' })
      fireEvent.click(share)
      const first = status.firstElementChild
      act(() => {
        vi.advanceTimersByTime(6000)
      })

      // Act
      fireEvent.click(share)
      act(() => {
        vi.advanceTimersByTime(7999)
      })

      // Assert
      expect(status).toHaveTextContent('공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.')
      expect(status.firstElementChild).not.toBe(first)

      // Act
      act(() => {
        vi.advanceTimersByTime(1)
      })

      // Assert
      expect(status).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })

  it('문맥 막대의 실제 높이를 문서의 --bar-offset 변수로 기록하고, 높이가 바뀌면 다시 기록한다', () => {
    // Arrange: 막대는 화면 폭과 표시 항목에 따라 여러 줄이 되므로, 막대 아래에 고정하는 영역은 실제 높이를 사용한다.
    const notify: (() => void)[] = []
    class FakeResizeObserver {
      constructor(callback: () => void) {
        notify.push(callback)
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    let height = 70.4
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(() => DOMRect.fromRect({ width: 1920, height }))
    const offset = () => document.documentElement.style.getPropertyValue('--bar-offset')
    try {
      // Act
      const { unmount } = renderBar()

      // Assert
      expect(offset()).toBe('71px')

      // Act
      height = 95
      act(() => notify.forEach((callback) => callback()))

      // Assert
      expect(offset()).toBe('95px')

      // Act
      unmount()

      // Assert
      expect(offset()).toBe('')
    } finally {
      rect.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('현재 시나리오의 CSV 파일을 내려받는다', async () => {
    // Arrange
    const { download } = renderBar()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }))

    // Assert
    await waitFor(() => expect(download).toHaveBeenCalledOnce())
    const [file] = download.mock.calls[0] as [ExportedFile]
    expect(file.fileName).toMatch(/^ai-cost-run-[0-9a-f]{16}\.csv$/)
    expect(file.content).toContain('계산 실행 ID')
  })

  it('CSV 파일을 만들 수 없으면 사유를 알린다', async () => {
    // Arrange
    renderBar(ready(), {
      services: {
        ...services(),
        exportCsv: async () => failure(new ApplicationError('INVALID_SCENARIO', '입력 오류')),
      },
    })

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }))

    // Assert
    expect(
      await screen.findByText('CSV 파일을 만들 수 없다(INVALID_SCENARIO).'),
    ).toBeInTheDocument()
  })
})

describe('ContextBar 예상하지 못한 오류', () => {
  it('CSV 내보내기 유스케이스가 예외를 던지면 사유를 알린다', async () => {
    // Arrange
    renderBar(ready(), {
      services: { ...services(), exportCsv: () => Promise.reject(new Error('결함')) },
    })

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }))

    // Assert
    expect(
      await screen.findByText(
        'CSV 파일을 만들 수 없다(UNEXPECTED_ERROR). 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
      ),
    ).toBeInTheDocument()
  })

  it('견적 방식 전환 유스케이스가 예외를 던지면 사유와 새로 고침 안내를 막대 아래 작업 알림으로 알리고 시나리오를 바꾸지 않는다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(), {
      services: {
        ...services(twoSetRepository()),
        switchWorkloadSet: () => Promise.reject(new Error('결함')),
      },
      onScenarioChange,
    })

    // Act
    await userEvent.selectOptions(
      await within(bar()).findByRole('combobox', { name: '견적 방식' }),
      'synthetic-tasks',
    )

    // Assert: 알림을 막대 안에 두면 고정한 막대의 높이가 바뀌므로, 막대 아래에 겹쳐 표시하는 작업 알림에만 둔다.
    const text =
      '견적 방식을 바꾸지 못했다(UNEXPECTED_ERROR). 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.'
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(text),
    )
    expect(within(bar()).getAllByText(/견적 방식을 바꾸지 못했다/)).toHaveLength(1)
    expect(onScenarioChange).not.toHaveBeenCalled()
  })
})

describe('ContextBar 견적 방식', () => {
  const selector = () => within(bar()).findByRole('combobox', { name: '견적 방식' })

  it('릴리스의 업무 묶음을 견적 방식으로 표시하고 현재 묶음을 선택한다', async () => {
    // Act
    renderBar(ready(), { services: services(twoSetRepository()) })

    // Assert
    const select = await selector()
    expect(select).toHaveValue('synthetic-set')
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['합성 전사 계획', '합성 업무 단위 견적'])
    expect(select).toHaveAccessibleDescription(
      '견적 방식을 바꾸면 업무 조건, 직원 수, 선택 조합, 기준안을 그 방식의 기준값으로 바꾼다.',
    )
  })

  it('견적 방식을 바꾸면 새 업무 묶음의 시나리오로 바꾼다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    const switchWorkloadSet = vi.fn(async (): Promise<Result<ScenarioInput>> =>
      success(taskScenario()),
    )
    renderBar(ready(), {
      services: { ...services(twoSetRepository()), switchWorkloadSet },
      onScenarioChange,
    })

    // Act
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')

    // Assert
    expect(switchWorkloadSet).toHaveBeenCalledWith(syntheticScenario(), 'synthetic-tasks')
    await waitFor(() => expect(onScenarioChange).toHaveBeenCalledWith(taskScenario()))
  })

  it('견적 방식을 바꾸지 못하면 사유를 막대 아래 작업 알림으로 알리고 시나리오를 바꾸지 않는다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    const switchWorkloadSet = async (): Promise<Result<ScenarioInput>> =>
      failure(new ApplicationError('WORKLOAD_SET_NOT_FOUND', '업무 묶음이 없다.'))
    renderBar(ready(), {
      services: { ...services(twoSetRepository()), switchWorkloadSet },
      onScenarioChange,
    })

    // Act
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
        '견적 방식을 바꾸지 못했다(WORKLOAD_SET_NOT_FOUND).',
      ),
    )
    expect(within(bar()).getAllByText(/견적 방식을 바꾸지 못했다/)).toHaveLength(1)
    expect(onScenarioChange).not.toHaveBeenCalled()
  })

  it('전환에 실패한 뒤 다시 전환하면 이전 실패 알림을 지운다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    const switchWorkloadSet = vi
      .fn<() => Promise<Result<ScenarioInput>>>()
      .mockResolvedValueOnce(
        failure(new ApplicationError('WORKLOAD_SET_NOT_FOUND', '업무 묶음이 없다.')),
      )
      .mockResolvedValueOnce(success(taskScenario()))
    renderBar(ready(), {
      services: { ...services(twoSetRepository()), switchWorkloadSet },
      onScenarioChange,
    })
    const status = () => screen.getByRole('status', { name: '작업 상태' })
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')
    await waitFor(() => expect(status()).toHaveTextContent('견적 방식을 바꾸지 못했다'))

    // Act
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')

    // Assert
    await waitFor(() => expect(onScenarioChange).toHaveBeenCalledWith(taskScenario()))
    expect(status()).toBeEmptyDOMElement()
  })

  it('전환 실패 뒤 다른 작업의 알림을 표시했으면, 다시 전환해도 다른 작업의 알림은 삭제하지 않는다', async () => {
    // Arrange: 전환에 실패한 뒤 CSV 내보내기에도 실패해, 작업 알림이 CSV 실패 알림으로 바뀐다.
    const onScenarioChange = vi.fn()
    const switchWorkloadSet = vi
      .fn<() => Promise<Result<ScenarioInput>>>()
      .mockResolvedValueOnce(
        failure(new ApplicationError('WORKLOAD_SET_NOT_FOUND', '업무 묶음이 없다.')),
      )
      .mockResolvedValueOnce(success(taskScenario()))
    renderBar(ready(), {
      services: {
        ...services(twoSetRepository()),
        switchWorkloadSet,
        exportCsv: async () => failure(new ApplicationError('INVALID_SCENARIO', '입력 오류')),
      },
      onScenarioChange,
    })
    const status = () => screen.getByRole('status', { name: '작업 상태' })
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')
    await waitFor(() => expect(status()).toHaveTextContent('견적 방식을 바꾸지 못했다'))
    await userEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }))
    await waitFor(() =>
      expect(status()).toHaveTextContent('CSV 파일을 만들 수 없다(INVALID_SCENARIO).'),
    )

    // Act
    await userEvent.selectOptions(await selector(), 'synthetic-tasks')

    // Assert: 다시 전환하면서 삭제하는 알림은 이전 전환 실패 알림뿐이다.
    await waitFor(() => expect(onScenarioChange).toHaveBeenCalledWith(taskScenario()))
    expect(status()).toHaveTextContent('CSV 파일을 만들 수 없다(INVALID_SCENARIO).')
  })
})

describe('ContextBar 표시 통화', () => {
  const currencySelect = () => within(bar()).findByRole('combobox', { name: '표시 통화' })
  const rateInput = () => within(bar()).findByRole('textbox', { name: '환율 (KRW/USD)' })

  it('기준정보 통화와 환율을 기록한 통화를 표시 통화로 고를 수 있고, 현재 표시 통화를 선택한다', async () => {
    // Act
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW' })), {
      onScenarioChange: vi.fn(),
    })

    // Assert
    const select = await currencySelect()
    expect(select).toHaveValue('KRW')
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['USD', 'KRW'])
    expect(select).toHaveAccessibleDescription(
      '결과 금액을 선택한 통화로 환산해 표시한다. 입력 칸의 금액은 기준정보 통화로 입력한다.',
    )
  })

  it('표시 통화를 원화로 바꾸면 표시 통화를 기록한 시나리오로 바꾼다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(), { onScenarioChange })

    // Act
    await userEvent.selectOptions(await currencySelect(), 'KRW')

    // Assert
    expect(onScenarioChange).toHaveBeenLastCalledWith(syntheticScenario({ displayCurrency: 'KRW' }))
  })

  it('기준정보 통화로 돌아가면 표시 통화와 사용자 입력 환율을 뺀다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' })), {
      onScenarioChange,
    })

    // Act
    await userEvent.selectOptions(await currencySelect(), 'USD')

    // Assert
    expect(onScenarioChange).toHaveBeenLastCalledWith(syntheticScenario())
  })

  it('원화로 표시하면 기준정보 환율과 기준일을 알리고, 환율을 입력하면 사용자 입력 환율로 바꾼다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW' })), { onScenarioChange })
    const input = await rateInput()

    // Act
    await userEvent.type(input, '1400{Enter}')

    // Assert
    expect(input).toHaveAttribute('placeholder', '1,300')
    expect(input).toHaveAccessibleDescription(
      '기준정보 환율을 적용한다. 기준정보 환율은 2026-09-25 기준 1,300원/달러이다. 값을 입력하면 입력한 환율을 적용한다.',
    )
    expect(onScenarioChange).toHaveBeenLastCalledWith(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )
  })

  it('0보다 큰 숫자가 아닌 환율은 적용하지 않고 사유를 알리며, 환율을 지우면 기준정보 환율로 돌아간다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' })), {
      onScenarioChange,
    })
    const input = await rateInput()
    expect(input).toHaveValue('1400')

    // Act
    await userEvent.clear(input)
    await userEvent.type(input, '0{Enter}')

    // Assert
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(within(bar()).getByText('환율은 0보다 큰 숫자로 입력한다.')).toBeInTheDocument()
    expect(onScenarioChange).not.toHaveBeenCalled()

    // Act
    await userEvent.clear(input)
    await userEvent.tab()

    // Assert
    expect(onScenarioChange).toHaveBeenLastCalledWith(syntheticScenario({ displayCurrency: 'KRW' }))
  })

  it('Enter 없이 칸을 벗어나 적용하지 않은 환율은 입력 칸 옆에 적용하지 않음을 표시하고 알림으로 사유를 알린다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW' })), { onScenarioChange })
    const input = await rateInput()

    // Act
    await userEvent.type(input, 'abc')
    await userEvent.tab()

    // Assert
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(within(bar()).getByRole('alert')).toHaveTextContent('환율은 0보다 큰 숫자로 입력한다.')
    expect(rateTag()).toEqual({
      current: '적용하지 않음',
      labels: ['2026-09-25 기준', '사용자 입력', '적용하지 않음'],
    })
    expect(onScenarioChange).not.toHaveBeenCalled()
  })

  it('입력 칸 옆 표시는 세 문구를 모두 두고 현재 문구만 표시한다', async () => {
    // Arrange
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW' })), { onScenarioChange: vi.fn() })
    const input = await rateInput()
    expect(rateTag().current).toBe('2026-09-25 기준')

    // Act
    await userEvent.type(input, 'abc{Enter}')

    // Assert
    expect(rateTag()).toEqual({
      current: '적용하지 않음',
      labels: ['2026-09-25 기준', '사용자 입력', '적용하지 않음'],
    })

    // Act
    await userEvent.type(input, '{Backspace}')

    // Assert
    expect(rateTag().current).toBe('2026-09-25 기준')
  })

  it('자릿수 구분 쉼표와 공백을 넣은 환율은 쉼표와 공백을 지운 값으로 적용한다', async () => {
    // Arrange
    const onScenarioChange = vi.fn()
    renderBar(ready(syntheticScenario({ displayCurrency: 'KRW' })), { onScenarioChange })

    // Act: 자리 표시는 '1,300'처럼 쉼표를 넣어 기준정보 환율을 보여준다.
    await userEvent.type(await rateInput(), '1,400 {Enter}')

    // Assert
    expect(onScenarioChange).toHaveBeenLastCalledWith(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )
    expect(within(bar()).queryByRole('alert')).toBeNull()
  })

  it('Enter로 환율을 적용해 시나리오가 바뀌어도 입력 칸을 다시 만들지 않고 키보드 초점을 유지한다', async () => {
    // Arrange
    const onChange = vi.fn()
    render(
      <StatefulBar initial={syntheticScenario({ displayCurrency: 'KRW' })} onChange={onChange} />,
    )
    const input = await rateInput()

    // Act
    await userEvent.type(input, '1400{Enter}')

    // Assert
    expect(onChange).toHaveBeenLastCalledWith(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )
    expect(input.isConnected).toBe(true)
    expect(input).toHaveFocus()
    expect(input).toHaveValue('1400')
  })

  it('적용하지 않은 입력이 있어도 시나리오의 환율이 다른 경로로 바뀌면 바뀐 환율을 표시한다', async () => {
    // Arrange
    const props = {
      services: services(),
      buildShareUrl: vi.fn(() => 'https://example.test/?s=shared'),
      download: vi.fn(),
      onScenarioChange: vi.fn(),
    }
    const { rerender } = render(
      <ContextBar
        state={ready(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }))}
        {...props}
      />,
    )
    const input = await rateInput()
    await userEvent.clear(input)
    await userEvent.type(input, '1450')

    // Act
    rerender(
      <ContextBar
        state={ready(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1500' }))}
        {...props}
      />,
    )

    // Assert
    expect(await rateInput()).toHaveValue('1500')
  })

  it('버린 입력은 시나리오의 환율이 다른 값으로 바뀌었다가 이전 값으로 돌아와도 다시 표시하지 않는다', async () => {
    // Arrange
    const props = {
      services: services(),
      buildShareUrl: vi.fn(() => 'https://example.test/?s=shared'),
      download: vi.fn(),
      onScenarioChange: vi.fn(),
    }
    const barWith = (exchangeRate: string) => (
      <ContextBar
        state={ready(syntheticScenario({ displayCurrency: 'KRW', exchangeRate }))}
        {...props}
      />
    )
    const { rerender } = render(barWith('1400'))
    const input = await rateInput()
    await userEvent.clear(input)
    await userEvent.type(input, '1450')

    // Act
    rerender(barWith('1500'))
    rerender(barWith('1400'))

    // Assert
    expect(await rateInput()).toHaveValue('1400')
  })

  it('기준정보 통화로 표시하면 환율 입력 칸이 없다', async () => {
    // Act
    renderBar(ready(), { onScenarioChange: vi.fn() })

    // Assert
    await currencySelect()
    expect(within(bar()).queryByRole('textbox', { name: /환율/ })).toBeNull()
  })
})

describe('ContextBar 시나리오 저장·불러오기', () => {
  const SAVED = syntheticScenario({ pricingCondition: 'on_demand' })
  const RESTORE_ERROR: ScenarioLoadState = {
    status: 'error',
    error: { code: 'SHARE_STATE_INVALID', message: '해석할 수 없다', issues: [] },
  }

  function libraryWith(repository: FakeScenarioRepository = new FakeScenarioRepository()) {
    return { services: libraryServices(repository), onLoad: vi.fn() }
  }

  function savedRepository() {
    const repository = new FakeScenarioRepository()
    repository.entries.set(
      'plan-a',
      savedEntry('plan-a', '예산 검토안', '2026-09-20T09:00:00.000Z', SAVED),
    )
    return repository
  }

  const openButton = () => within(bar()).getByRole('button', { name: '브라우저 저장·불러오기' })
  const libraryDialog = () => screen.findByRole('dialog', { name: '시나리오 저장·불러오기' })

  it('저장·불러오기 창에서 불러온 시나리오를 저장소에 전달하고, 창을 닫은 뒤 불러왔음을 알린다', async () => {
    // Arrange
    const library = libraryWith(savedRepository())
    renderBar(ready(), { library })
    const user = userEvent.setup()
    await user.click(openButton())

    // Act
    await user.click(await within(await libraryDialog()).findByRole('button', { name: '불러오기' }))

    // Assert
    await waitFor(() => expect(library.onLoad).toHaveBeenCalledWith(SAVED))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
      "'예산 검토안' 시나리오를 불러왔다.",
    )
    expect(openButton()).toHaveFocus()
  })

  it('저장하거나 불러온 이름을 다음에 창을 열 때 이름 칸에 채운다', async () => {
    // Arrange
    renderBar(ready(), { library: libraryWith() })
    const user = userEvent.setup()
    await user.click(openButton())
    const dialog = await libraryDialog()
    await user.type(within(dialog).getByRole('textbox', { name: '시나리오 이름' }), '예산 검토안')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await within(dialog).findByText("'예산 검토안' 시나리오를 저장했다.")
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))

    // Act
    await user.click(openButton())

    // Assert
    expect(
      within(await libraryDialog()).getByRole('textbox', { name: '시나리오 이름' }),
    ).toHaveValue('예산 검토안')
  })

  it('저장·불러오기 창을 열면 열려 있던 공유 링크 창을 닫는다', async () => {
    // Arrange
    renderBar(ready(), { library: libraryWith() })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Act
    await user.click(openButton())

    // Assert
    await libraryDialog()
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).toBeNull()
  })

  it('시나리오를 준비하지 못한 오류 상태에서는 저장·불러오기 버튼만 표시한다', () => {
    // Act
    renderBar(RESTORE_ERROR, {
      services: { calculateScenario: vi.fn(), exportCsv: vi.fn(), switchWorkloadSet: vi.fn() },
      library: libraryWith(),
    })

    // Assert
    expect(bar()).toHaveTextContent('시나리오를 준비하지 못했다.')
    expect(
      within(bar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['브라우저 저장·불러오기'])
  })

  it('오류 상태에서 저장한 시나리오를 불러오면 시나리오 정보를 표시하고, 불러왔음을 계속 알린다', async () => {
    // Arrange
    const repository = savedRepository()
    function RestoringBar() {
      const [state, setState] = useState<ScenarioLoadState>(RESTORE_ERROR)
      return (
        <ContextBar
          state={state}
          services={sharedServices}
          buildShareUrl={() => 'https://example.test/?s=shared'}
          download={() => undefined}
          library={{
            services: libraryServices(repository),
            onLoad: (scenario) => setState(ready(scenario)),
          }}
        />
      )
    }
    render(<RestoringBar />)
    const user = userEvent.setup()
    await user.click(openButton())
    const dialog = await libraryDialog()
    expect(within(dialog).queryByRole('textbox', { name: '시나리오 이름' })).toBeNull()

    // Act
    await user.click(await within(dialog).findByRole('button', { name: '불러오기' }))

    // Assert
    await waitFor(() => expect(fact('단가 조건')).toBe('온디맨드'))
    expect(screen.getByRole('status', { name: '작업 상태' })).toHaveTextContent(
      "'예산 검토안' 시나리오를 불러왔다.",
    )
    expect(openButton()).toHaveFocus()
    expect(within(bar()).getByRole('button', { name: '공유 링크 만들기' })).toBeVisible()
  })
})

describe('ContextBar 새 가격 버전의 결론 영향(2D 6-3)', () => {
  const VERSIONS = {
    defaultReleaseId: 'synthetic-release',
    versions: [
      {
        releaseId: 'synthetic-release',
        title: '합성 기준정보',
        priceAsOf: '2026-06',
        withdrawn: false,
        replacementReleaseId: null,
      },
      {
        releaseId: 'release-2',
        title: '10월 가격',
        priceAsOf: '2026-10-01',
        withdrawn: false,
        replacementReleaseId: null,
      },
    ],
  }
  const bundle = (priceReleaseId: string) => ({
    priceReleaseId,
    benchmarkSnapshotId: 'inferencex-2026-09-29',
    gpuPriceCatalogId: 'gpu-prices-2026-09',
    modelPerformanceSnapshotId: 'epoch-2026-09-30',
    exchangeRateRevisionId: `release:${priceReleaseId}`,
    source: 'published' as const,
    fallbackReason: null,
  })
  const money = (amount: string) => ({
    status: 'calculated' as const,
    value: { amount, currency: 'USD' },
  })

  function renderWithImpact(impact: PriceImpactDto) {
    let call = 0
    const previewImpact = vi.fn(async () => success(impact))
    render(
      <ContextBar
        state={ready()}
        services={{
          ...services(),
          referenceVersions: {
            listVersions: async () => success(VERSIONS),
            changeVersion: async (input, releaseId) =>
              success({
                kind: 'kept',
                scenario: { ...input, releaseId },
                contractCleared: false,
                issues: [],
              }),
            currentData: async () => bundle(call++ === 0 ? 'synthetic-release' : 'release-2'),
            previewImpact,
          },
        }}
        buildShareUrl={() => 'https://example.test/?s=shared'}
        onScenarioChange={vi.fn()}
      />,
    )
    return { previewImpact }
  }

  it('새 버전 표지와 함께 가격 변경 건수, 변경 전후 누적 비용, 결론 변경 여부를 표시한다', async () => {
    // Arrange
    const { previewImpact } = renderWithImpact({
      targetReleaseId: 'release-2',
      changedOptionIds: ['api-basic'],
      discontinuedOptionIds: [],
      comparable: true,
      before: money('35520'),
      after: money('71040'),
      conclusionChanged: false,
    })
    await screen.findByRole('combobox', { name: '기준정보' })

    // Act
    fireEvent.focus(window)

    // Assert
    const impact = await screen.findByText(/선택 조합 가격 변경 1건/)
    expect(impact).toHaveTextContent('누적 $35,520 → $71,040')
    expect(impact).toHaveTextContent('결론 변경 없음')
    expect(previewImpact).toHaveBeenCalledWith(expect.anything(), 'release-2')
  })

  it('결론이 바뀌면 결론 변경을 표시한다', async () => {
    // Arrange
    renderWithImpact({
      targetReleaseId: 'release-2',
      changedOptionIds: ['api-balanced'],
      discontinuedOptionIds: [],
      comparable: true,
      before: money('35520'),
      after: money('36000'),
      conclusionChanged: true,
    })
    await screen.findByRole('combobox', { name: '기준정보' })

    // Act
    fireEvent.focus(window)

    // Assert
    expect(await screen.findByText(/결론 변경 있음/)).toBeInTheDocument()
  })

  it('사용 중인 대안이 새 버전에 없으면 비교하지 않고 입력 재설정이 필요하다고 표시한다', async () => {
    // Arrange
    renderWithImpact({
      targetReleaseId: 'release-2',
      changedOptionIds: [],
      discontinuedOptionIds: ['api-balanced'],
      comparable: false,
      before: money('35520'),
      after: null,
      conclusionChanged: null,
    })
    await screen.findByRole('combobox', { name: '기준정보' })

    // Act
    fireEvent.focus(window)

    // Assert
    expect(
      await screen.findByText(/중단한 대안 1건 · 전환하면 입력을 다시 만든다/),
    ).toBeInTheDocument()
  })
})
