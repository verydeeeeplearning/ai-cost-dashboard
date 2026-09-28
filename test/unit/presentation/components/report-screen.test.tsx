import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ReportDto } from '@/application/dtos/report'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, failure, type Result } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { ReportScreen, type ReportServices } from '@/presentation/components/report-screen'
import { syntheticScenario } from '../../../support/application'
import { reportFixture } from '../../../support/presentation'

const FILE: ExportedFile = {
  fileName: 'ai-cost-run-0123456789abcdef.json',
  mimeType: 'application/json;charset=utf-8',
  content: '{}\n',
}

async function setup(overrides: Partial<ReportServices> = {}) {
  const { scenario, report } = await reportFixture()
  const services: ReportServices = {
    buildReport: vi.fn(async () => ({ ok: true, value: report }) as Result<ReportDto>),
    exportJson: vi.fn(async () => ({ ok: true, value: FILE }) as Result<ExportedFile>),
    ...overrides,
  }
  const print = vi.fn()
  const download = vi.fn()
  const onStartWithDefault = vi.fn()
  const view = render(
    <ReportScreen
      scenario={scenario}
      services={services}
      print={print}
      download={download}
      onStartWithDefault={onStartWithDefault}
    />,
  )
  return {
    scenario,
    report,
    services,
    print,
    download,
    onStartWithDefault,
    view,
    user: userEvent.setup(),
  }
}

const actions = () => screen.getByRole('complementary', { name: '보고서 작업' })

describe('ReportScreen', () => {
  it('JSON 파일을 내려받은 직후 다시 눌러도 1회만 생성하며, 1초 뒤에는 다시 내려받을 수 있다', async () => {
    const { download, user } = await setup()
    const button = await screen.findByRole('button', { name: 'JSON 내보내기' })
    await user.click(button)
    await new Promise((done) => setTimeout(done, 16))
    await user.click(button)
    expect(download).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'false'), { timeout: 1500 })
    await user.click(button)
    expect(download).toHaveBeenCalledTimes(2)
  })
  it('보고서를 만드는 동안 진행 상태를 알리고, 만든 뒤 보고서와 보고서 작업 영역을 표시한다', async () => {
    // Arrange
    let resolve: (value: Result<ReportDto>) => void = () => undefined
    const pending = new Promise<Result<ReportDto>>((settle) => {
      resolve = settle
    })
    const { scenario, report, services } = await setup({ buildReport: vi.fn(() => pending) })

    // Assert: 진행 상태
    expect(screen.getByRole('status')).toHaveTextContent('보고서를 만드는 중이다.')

    // Act
    resolve({ ok: true, value: report })

    // Assert
    expect(
      await screen.findByRole('heading', { level: 1, name: '비용 검토 보고서' }),
    ).toBeInTheDocument()
    expect(services.buildReport).toHaveBeenCalledWith(scenario)
    expect(within(actions()).getByRole('button', { name: '인쇄' })).toBeEnabled()
    expect(within(actions()).getByRole('button', { name: 'JSON 내보내기' })).toBeEnabled()
  })

  it('보고서를 만들 수 없으면 오류 코드와 입력 오류를 알리고, 기본 시나리오로 다시 시작할 수 있다', async () => {
    // Arrange
    const { onStartWithDefault, user } = await setup({
      buildReport: vi.fn(async () =>
        failure<ReportDto>(
          new ApplicationError('INVALID_SCENARIO', '시나리오 입력이 규칙을 벗어났다.', [
            { path: 'selection.chat', code: 'UNKNOWN_OPTION', message: '없는 대안이다' },
          ]),
        ),
      ),
    })

    // Assert
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      '보고서를 만들 수 없다(INVALID_SCENARIO): 시나리오 입력이 규칙을 벗어났다.',
    )
    expect(alert).toHaveTextContent('selection.chat')

    // Act
    await user.click(within(alert).getByRole('button', { name: '기본 시나리오로 시작' }))

    // Assert
    expect(onStartWithDefault).toHaveBeenCalledTimes(1)
  })

  it('보고서 유스케이스가 예외를 던지면 페이지를 새로 고친 뒤 다시 시도하도록 알린다', async () => {
    // Arrange
    await setup({ buildReport: vi.fn(async () => Promise.reject(new Error('결함'))) })

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '보고서를 만들 수 없다(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
  })

  it('인쇄 버튼을 누르면 브라우저의 인쇄 창을 연다', async () => {
    // Arrange
    const { print, user } = await setup()
    const button = await screen.findByRole('button', { name: '인쇄' })

    // Act
    await user.click(button)

    // Assert
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('JSON 내보내기 버튼을 누르면 현재 시나리오로 JSON 파일을 만들어 내려받고 파일 이름을 알린다', async () => {
    // Arrange
    const { scenario, services, download, user } = await setup()
    const button = await screen.findByRole('button', { name: 'JSON 내보내기' })

    // Act
    await user.click(button)

    // Assert
    expect(services.exportJson).toHaveBeenCalledWith(scenario)
    expect(download).toHaveBeenCalledWith(FILE)
    expect(within(actions()).getByRole('status')).toHaveTextContent(
      'ai-cost-run-0123456789abcdef.json 파일을 내려받았다.',
    )
  })

  it('JSON 파일을 만드는 동안 버튼을 비활성 상태로 알리고 초점을 유지하며, 다시 눌러도 같은 파일을 두 번 만들지 않는다', async () => {
    // Arrange
    let resolve: (value: Result<ExportedFile>) => void = () => undefined
    const pending = new Promise<Result<ExportedFile>>((settle) => {
      resolve = settle
    })
    const exportJson = vi.fn((): Promise<Result<ExportedFile>> => pending)
    const { download, user } = await setup({ exportJson })
    const button = await screen.findByRole('button', { name: 'JSON 내보내기' })

    // Act
    await user.click(button)
    await user.click(button)

    // Assert
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveFocus()
    expect(within(actions()).getByRole('status')).toHaveTextContent('JSON 파일을 만드는 중이다.')

    // Act
    resolve({ ok: true, value: FILE })

    // Assert
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'false'), { timeout: 1500 })
    expect(exportJson).toHaveBeenCalledTimes(1)
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('JSON 파일을 만들 수 없으면 오류 코드를 알리고 내려받지 않는다', async () => {
    // Arrange
    const { download, user } = await setup({
      exportJson: vi.fn(async () =>
        failure<ExportedFile>(new ApplicationError('INVALID_SCENARIO', '입력 오류')),
      ),
    })

    // Act
    await user.click(await screen.findByRole('button', { name: 'JSON 내보내기' }))

    // Assert
    expect(within(actions()).getByRole('status')).toHaveTextContent(
      'JSON 파일을 만들 수 없다(INVALID_SCENARIO).',
    )
    expect(download).not.toHaveBeenCalled()
  })

  it('JSON 내보내기가 예외를 던지면 페이지를 새로 고친 뒤 다시 시도하도록 알린다', async () => {
    // Arrange
    const { download, user } = await setup({
      exportJson: vi.fn(async () => Promise.reject(new Error('결함'))),
    })

    // Act
    await user.click(await screen.findByRole('button', { name: 'JSON 내보내기' }))

    // Assert
    expect(within(actions()).getByRole('status')).toHaveTextContent(
      'JSON 파일을 만들지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    expect(download).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'JSON 내보내기' })).toHaveAttribute(
      'aria-disabled',
      'false',
    )
  })

  it('보고서 작업 영역의 목차는 보고서의 각 절로 연결한다', async () => {
    // Arrange
    const { view } = await setup()
    await screen.findByRole('heading', { level: 1, name: '비용 검토 보고서' })

    // Act
    const links = within(
      within(actions()).getByRole('navigation', { name: '보고서 목차' }),
    ).getAllByRole('link')

    // Assert
    expect(links.map((link) => link.textContent)).toEqual([
      '결론',
      '핵심 지표',
      '기간별 비용',
      '업무별 선택',
      '결론이 달라지는 조건',
      '확인이 필요한 가정',
      '비교 조건 점검',
      '계산 기준',
      '확인 사항',
    ])
    for (const link of links) {
      const target = link.getAttribute('href')?.slice(1) ?? ''
      expect(view.container.querySelector(`[id="${target}"]`)).not.toBeNull()
    }
  })

  it('시나리오가 바뀌면 이전 시나리오의 늦은 결과를 표시하지 않고 새 시나리오의 보고서를 표시한다', async () => {
    // Arrange
    const [first, second] = await Promise.all([
      reportFixture(),
      reportFixture(syntheticScenario({ displayCurrency: 'KRW' })),
    ])
    let resolveFirst: (value: Result<ReportDto>) => void = () => undefined
    const buildReport = vi.fn((input: ScenarioInput) =>
      input === first.scenario
        ? new Promise<Result<ReportDto>>((settle) => {
            resolveFirst = settle
          })
        : Promise.resolve<Result<ReportDto>>({ ok: true, value: second.report }),
    )
    const services: ReportServices = { buildReport, exportJson: vi.fn() }
    const view = render(<ReportScreen scenario={first.scenario} services={services} />)

    // Act
    view.rerender(<ReportScreen scenario={second.scenario} services={services} />)
    await screen.findByRole('heading', { level: 1, name: '비용 검토 보고서' })
    resolveFirst({ ok: true, value: first.report })

    // Assert
    await waitFor(() =>
      expect(screen.getByRole('region', { name: '계산 기준' })).toHaveTextContent('KRW, 1 USD'),
    )
    expect(screen.getByRole('region', { name: '계산 기준' })).toHaveTextContent(
      second.report.record.runId,
    )
  })

  it('시나리오가 바뀌면 새 보고서가 도착할 때까지 이전 보고서를 숨기고 만드는 중이라고 알린다', async () => {
    // Arrange
    const [first, second] = await Promise.all([
      reportFixture(),
      reportFixture(syntheticScenario({ displayCurrency: 'KRW' })),
    ])
    let resolveSecond: (value: Result<ReportDto>) => void = () => undefined
    const buildReport = vi.fn((input: ScenarioInput) =>
      input === first.scenario
        ? Promise.resolve<Result<ReportDto>>({ ok: true, value: first.report })
        : new Promise<Result<ReportDto>>((settle) => {
            resolveSecond = settle
          }),
    )
    const services: ReportServices = { buildReport, exportJson: vi.fn() }
    const view = render(<ReportScreen scenario={first.scenario} services={services} />)
    await screen.findByRole('heading', { level: 1, name: '비용 검토 보고서' })

    // Act
    view.rerender(<ReportScreen scenario={second.scenario} services={services} />)

    // Assert
    // 이전 보고서의 계산 실행 ID와 금액을 새 시나리오의 결과로 읽지 않도록, 보고서와 내보내기 버튼을 표시하지 않는다.
    expect(screen.getByRole('status')).toHaveTextContent('보고서를 만드는 중이다.')
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.queryByText(first.report.record.runId)).not.toBeInTheDocument()

    resolveSecond({ ok: true, value: second.report })

    await waitFor(() =>
      expect(screen.getByRole('region', { name: '계산 기준' })).toHaveTextContent(
        second.report.record.runId,
      ),
    )
  })
})

describe('ReportScreen 근거 보기', () => {
  it('핵심 지표의 근거 보기를 누르면 근거 창을 열고, 닫으면 누른 버튼으로 초점을 돌려준다', async () => {
    // Arrange
    const { user } = await setup()
    const opener = await screen.findByRole('button', { name: '선택 조합 합계 근거 보기' })

    // Act
    await user.click(opener)

    // Assert
    const dialog = screen.getByRole('dialog', { name: '선택 조합 합계 근거' })
    expect(within(dialog).getByText('1년차 · GPU 임대')).toBeInTheDocument()
    expect(within(dialog).getByText('선택 조합 1년차~2년차 누적')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('업무 행의 근거 보기를 누르면 그 업무에 배분한 기간별 금액의 근거를 연다', async () => {
    // Arrange
    const { user } = await setup()

    // Act
    await user.click(
      await screen.findByRole('button', { name: '업무 chat · API api-basic 금액 근거 보기' }),
    )

    // Assert
    const dialog = screen.getByRole('dialog', { name: '업무 chat · API api-basic 금액 근거' })
    expect(within(dialog).getByText('1년차')).toBeInTheDocument()
    expect(within(dialog).getByText('2년차')).toBeInTheDocument()
  })
})
