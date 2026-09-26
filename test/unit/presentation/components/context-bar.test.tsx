import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { failure, ApplicationError, type Result } from '@/application/errors'
import type { ExportTable, ExportedFile } from '@/application/ports/result-exporter'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import type { ScenarioLoadState } from '@/presentation/state/scenario-store'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'
import { mixFixture } from '../../../support/presentation'

function services(): ContextBarServices {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  }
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
  render(<ContextBar {...props} />)
  return { download, buildShareUrl, services: props.services }
}

const bar = () => screen.getByRole('banner', { name: '시나리오 정보' })

/** 문맥 막대의 항목 이름에 대응하는 값을 읽는다. */
function fact(label: string): string | null | undefined {
  const term = within(bar()).getByText(label, { selector: 'dt' })
  return term.nextElementSibling?.textContent
}

describe('ContextBar', () => {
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
    expect(fact('통화')).toBe('USD')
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
      services: { calculateScenario: vi.fn(), exportCsv: vi.fn() },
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
      },
    })

    // Assert
    await waitFor(() => expect(fact('계산 실행')).toBe('계산할 수 없음(INVALID_SCENARIO)'))
  })

  it('공유 링크를 만들어 복사하고 링크를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { buildShareUrl } = renderBar({
      status: 'ready',
      scenario: syntheticScenario(),
      viewMode: 'presentation',
      questionType: 'savings',
    })

    // Act
    await user.click(screen.getByRole('button', { name: '공유 링크 만들기' }))

    // Assert
    expect(buildShareUrl).toHaveBeenCalledWith(syntheticScenario(), {
      viewMode: 'presentation',
      questionType: 'savings',
    })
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
    expect(screen.getByRole('status', { name: '공유 상태' })).toHaveTextContent(
      '공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.',
    )
    expect(screen.queryByRole('textbox', { name: '공유 링크' })).not.toBeInTheDocument()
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
