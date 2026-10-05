import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ReportDto } from '@/application/dtos/report'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { REPORT_SECTIONS, ReportView } from '@/presentation/components/report-view'
import { syntheticScenario, throughputSensitiveRelease } from '../../../support/application'
import { hardwareScenario } from '../../../support/hardware-options'
import { reportFixture } from '../../../support/presentation'

async function renderReport(scenario = syntheticScenario()) {
  const { report } = await reportFixture(scenario)
  const view = render(<ReportView report={report} />)
  return { report, view }
}

/** 이름 있는 절(region)이다. */
const section = (name: string) => screen.getByRole('region', { name })

describe('ReportView', () => {
  it('근거 버튼이 있는 행 머리글의 이름에는 업무 이름만 포함한다', async () => {
    const { report } = await reportFixture()
    render(<ReportView report={report} onShowEvidence={vi.fn()} />)
    const name = report.overview.workloads[0]!.name
    const row = within(section('업무별 선택')).getByRole('rowheader', { name })
    expect(row).toHaveAccessibleName(name)
    expect(within(row).getByRole('button')).toHaveAccessibleName(/근거 보기$/)
  })
  it('보고서 제목, 업무 묶음과 기간, 계산 실행 기록, 계산 기준을 표시한다', async () => {
    // Act
    const { report } = await renderReport()

    // Assert
    const article = screen.getByRole('article', { name: '비용 검토 보고서' })
    expect(
      within(article).getByRole('heading', { level: 1, name: '비용 검토 보고서' }),
    ).toBeInTheDocument()
    expect(article).toHaveTextContent('합성 전사 계획 · 1년차~2년차')
    // 계산 기준 절은 보고서 끝에 있으므로, 인쇄한 첫 쪽에서도 계산을 식별할 수 있도록 제목 아래에 실행 기록을 표시한다.
    expect(article).toHaveTextContent(
      `계산 실행 ID ${report.record.runId} · 가격 기준 ${report.record.priceAsOf} · 검증 전`,
    )
    const basis = section('계산 기준')
    expect(
      within(basis)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual([
      '업무 묶음',
      '기간과 직원 수',
      '기준정보',
      '가격 기준',
      '검증 상태',
      'GPU 단가 조건',
      '표시 통화',
      '계산 실행 ID',
      '계산 엔진 버전',
    ])
    expect(within(basis).getAllByRole('definition').at(7)).toHaveTextContent(report.record.runId)
  })

  it('결론은 배포 방식 선택 1개로 표시하고, 필요 예산과 추천 조합의 추가 절감 기회는 관련 결론 목록에 결론 문장만 표시한다', async () => {
    // Act
    await renderReport()

    // Assert
    const decisions = section('결론')
    expect(
      within(decisions)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['배포 방식 선택'])
    const related = within(decisions).getByRole('list', { name: '관련 결론' })
    const items = within(related).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent(/^필요 예산: /)
    expect(related).not.toHaveTextContent('Closed API')
    const mix = within(decisions).getByRole('group', { name: '배포 방식 선택' })
    expect(mix).toHaveTextContent('결론')
    expect(mix).toHaveTextContent('기준안보다 $16.4K(86.2%) 높다.')
    // 세 질문의 결론은 같은 선택 조합을 사용하므로, 업무별 선택을 질문마다 반복하지 않는다.
    expect(within(decisions).queryByRole('list', { name: '업무별 선택' })).toBeNull()
    expect(within(decisions).queryByText('업무 analysis: GPU 임대')).toBeNull()
  })

  it('조건부 결론은 결론이 유지되는 조건과 조건을 붙인 사유를 이름을 표시한 목록으로 구분한다', async () => {
    // Act
    const { report } = await reportFixture(syntheticScenario(), throughputSensitiveRelease())
    render(<ReportView report={report} />)

    // Assert
    const mix = within(section('결론')).getByRole('group', { name: '배포 방식 선택' })
    expect(mix).toHaveTextContent('조건부 결론')
    const conditions = within(mix).getByRole('list', { name: '결론이 유지되는 조건' })
    expect(conditions).toHaveTextContent(
      'GPU당 월 처리량이 13M 토큰 미만일 때 이 비교 결과가 유지된다(GPU 임대).',
    )
    const reasons = within(mix).getByRole('list', { name: '조건을 붙인 사유' })
    expect(reasons).toHaveTextContent('GPU 처리량이 추정값인 대안: GPU 임대')
    // 목록 이름은 화면과 인쇄물에서도 읽을 수 있도록 글자로 표시한다.
    expect(within(mix).getByText('결론이 유지되는 조건')).toBeInTheDocument()
    expect(within(mix).getByText('조건을 붙인 사유')).toBeInTheDocument()
  })

  it('핵심 지표는 요약 화면과 같이 세 자리 유효숫자로 줄여 표시하고, 기간별 표는 전체 금액으로 표시한다', async () => {
    // Act
    await renderReport()

    // Assert
    const kpis = section('핵심 지표')
    expect(kpis).toHaveTextContent('선택 조합 누적 비용(1년차~2년차)$35.5K')
    expect(kpis).toHaveTextContent('지정한 기준안 대비 차이+$16.4K(기준안보다 86.2% 높음)')
    expect(section('기간별 비용')).toHaveTextContent('$35,520')
    // 값이 긴 지표는 한 행 전체를 사용해, 두 열 격자에서 지표 하나만 남는 행이 생기지 않는다.
    expect(
      within(kpis)
        .getAllByRole('term')
        .filter((term) => term.parentElement?.dataset['wide'] === 'true')
        .map((term) => term.textContent),
    ).toEqual(['지정한 기준안 대비 차이'])
  })

  it('기간별 비용 표와 업무별 선택 표를 표시한다', async () => {
    // Act
    await renderReport()

    // Assert
    const periods = screen.getByRole('table', { name: '기간별 비용' })
    const [, first] = within(periods).getAllByRole('row')
    expect(within(first as HTMLElement).getByRole('rowheader')).toHaveTextContent('1년차')
    expect(first).toHaveTextContent('$14,760')
    expect(first).toHaveTextContent('$6,360')
    const workloads = screen.getByRole('table', { name: '업무별 선택' })
    expect(
      within(workloads)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['업무', '선택 대안', '기준안 대안', '1년차', '2년차', '누적'])
    const analysis = within(workloads).getByRole('row', { name: /업무 analysis/ })
    expect(
      within(analysis)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['GPU 임대', 'API api-balanced', '$8,760', '$8,760', '$17,520'])
  })

  it('미산정 금액은 사유를, 미산정 합계는 확인된 부분합을 함께 표시한다', async () => {
    // Act
    await renderReport(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    const workloads = screen.getByRole('table', { name: '업무별 선택' })
    expect(within(workloads).getByRole('row', { name: /업무 analysis/ })).toHaveTextContent(
      '미산정(단가 없음: GPU 단가)',
    )
    const periods = screen.getByRole('table', { name: '기간별 비용' })
    expect(periods).toHaveTextContent('미산정(단가 없음: GPU 단가) · 확인된 부분 $6,000')
  })

  it('결론이 달라지는 조건, 확인이 필요한 가정, 비교 조건 점검, 확인 사항, 출처를 표시한다', async () => {
    // Act
    const { report } = await renderReport()

    // Assert
    expect(section('결론이 달라지는 조건')).toHaveTextContent('운영 고정비')
    const assumptions = screen.getByRole('table', { name: '확인이 필요한 가정' })
    expect(within(assumptions).getAllByRole('rowheader')).toHaveLength(
      report.summary.assumptions.length,
    )
    // 가정마다 금액 행 다음에 설명 행을 두어, 설명이 표 전체 폭을 사용한다. 행 순서는 유스케이스가 정한 변화 폭 순서다.
    const [, ...rows] = within(assumptions).getAllByRole('row')
    report.summary.assumptions.forEach((assumption, index) => {
      const amounts = rows[index * 2] as HTMLElement
      const note = rows[index * 2 + 1] as HTMLElement
      expect(within(amounts).getByRole('rowheader')).toHaveTextContent(assumption.label)
      expect(within(amounts).getByRole('rowheader')).not.toHaveTextContent(assumption.note)
      expect(within(note).getByRole('cell')).toHaveTextContent(assumption.note)
      expect(within(note).getByRole('cell')).toHaveAttribute('colspan', '6')
    })
    expect(assumptions).toHaveTextContent('GPU당 월 처리량')
    expect(
      within(section('비교 조건 점검')).getByRole('list', { name: '선택 조합의 비교 조건' }),
    ).toBeInTheDocument()
    const issues = section('확인 사항')
    expect(issues).toHaveTextContent('확인 사항')
    expect(issues).toHaveTextContent('설명')
    expect(issues).toHaveTextContent('원본 위치 Sheet!A1')
    expect(screen.getByRole('article')).toHaveTextContent('출처: 테스트용 합성 값이다.')
  })

  it('목차가 연결하는 절마다 같은 ID의 절 제목이 있다', async () => {
    // Act
    const { view } = await renderReport()

    // Assert
    // 결론과 핵심 지표를 먼저 두고, 계산 기준과 확인 사항은 끝에 둔다.
    expect(REPORT_SECTIONS.map(({ id }) => id)).toEqual([
      'report-decisions',
      'report-kpis',
      'report-periods',
      'report-workloads',
      'report-conditions',
      'report-assumptions',
      'report-comparability',
      'report-basis',
      'report-issues',
    ])
    for (const { id, label } of REPORT_SECTIONS) {
      expect(view.container.querySelector(`#${id}`)).toHaveTextContent(label)
    }
    // 문서의 절 제목도 목차와 같은 순서로 둔다.
    expect(Array.from(view.container.querySelectorAll('h2'), ({ id }) => id)).toEqual(
      REPORT_SECTIONS.map(({ id }) => id),
    )
  })

  it('기간별 예산을 입력하면 기간별 비용 표에 예산과 예산 대비 차이 열을 추가한다', async () => {
    // Act
    await renderReport(
      syntheticScenario({
        budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
      }),
    )

    // Assert
    const periods = screen.getByRole('table', { name: '기간별 비용' })
    expect(
      within(periods)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual([
      '기간',
      '선택 조합',
      '누적',
      '기준안',
      '직원 1인당 월',
      '요청 1건당',
      '예산',
      '예산 대비',
    ])
    const [, first] = within(periods).getAllByRole('row')
    expect(first).toHaveTextContent('$15,000')
    expect(first).toHaveTextContent('-$240')
  })

  it('부호가 있는 금액은 부호(-, +)와 통화 기호, 숫자를 한 요소로 묶어, 부호 뒤에서 줄을 바꾸지 않게 한다', async () => {
    // Act: 예산 대비 차이는 비용에서 예산을 뺀 값이다. 1년차는 비용이 예산보다 작고(음수), 2년차는 크다(양수).
    await renderReport(
      syntheticScenario({
        budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '1' } },
      }),
    )

    // Assert: 예산 대비 차이는 행의 마지막 칸이다.
    const periods = screen.getByRole('table', { name: '기간별 비용' })
    const variances = within(periods)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.lastElementChild)
    expect(variances.map((cell) => cell?.textContent?.charAt(0))).toEqual(['-', '+'])
    for (const cell of variances) {
      expect(cell?.children).toHaveLength(1)
      expect(cell?.firstElementChild?.tagName).toBe('SPAN')
      expect(cell?.firstElementChild?.textContent).toBe(cell?.textContent)
    }
  })

  it('결론을 표시하지 않는 질문은 결론을 표시하지 않는 사유를 이름을 표시한 목록으로 표시한다', async () => {
    // Act
    await renderReport(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    const mix = within(section('결론')).getByRole('group', { name: '배포 방식 선택' })
    expect(within(mix).getByRole('list', { name: '결론을 표시하지 않는 사유' })).toBeInTheDocument()
    expect(within(mix).getByText('결론을 표시하지 않는 사유')).toBeInTheDocument()
  })

  it('전환 지점, 가정, 확인 사항이 없으면 절마다 없다는 문장을 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    // 전환 지점은 선택 항목이므로, 속성 자체를 뺀 요약을 만든다.
    const summary = Object.fromEntries(
      Object.entries(report.summary).filter(([key]) => key !== 'tippingPoint'),
    ) as unknown as ReportDto['summary']
    const empty: ReportDto = {
      ...report,
      summary: { ...summary, assumptions: [] },
      overview: { ...report.overview, knownIssues: [] },
    }

    // Act
    render(<ReportView report={empty} />)

    // Assert
    expect(section('결론이 달라지는 조건')).toHaveTextContent('비교할 GPU 임대 대안이 없다.')
    expect(section('확인이 필요한 가정')).toHaveTextContent('기준정보에 가정 범위가 없다.')
    expect(screen.queryByRole('table', { name: '확인이 필요한 가정' })).toBeNull()
    expect(section('확인 사항')).toHaveTextContent('기준정보에 기록한 확인 사항이 없다.')
  })

  it('보고서 문구에는 금지 표현이 없다', async () => {
    // Act
    await renderReport(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }))

    // Assert
    const text = screen.getByRole('article').textContent ?? ''
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(text).not.toContain(expression)
    }
  })
})

describe('ReportView 하드웨어 대안', () => {
  /** analysis 업무에 B200 대안을 선택한 형식 4 시나리오다. */
  const selectedHardware = () =>
    hardwareScenario(undefined, {
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })

  it('계산 기준 절에 하드웨어 대안별 하드웨어, 가격과 가격 출처, 측정 출처와 스냅숏 해시, 업무별 측정 곡선을 표시한다', async () => {
    // Act
    await renderReport(selectedHardware())

    // Assert
    const basis = section('계산 기준')
    const hardware = within(basis).getByRole('group', {
      name: '하드웨어 대안: NeoCloud GPU · B200',
    })
    expect(hardware).toHaveTextContent('하드웨어와 호스팅B200 · NeoCloud · GPU 1개 단위 임대')
    expect(hardware).toHaveTextContent('GPU 가격$4/GPU·시간 · 온디맨드')
    expect(hardware).toHaveTextContent(
      '가격 출처공개 임대 가격 · 2026-09-29 조회 · https://prices.example.com/lambda-b200',
    )
    expect(hardware).toHaveTextContent(
      /측정 출처SemiAnalysis InferenceX™ · 스냅숏 inferencex-2026-09-29 · 2026-09-29 조회 · 해시 [0-9a-f]{12}/,
    )
    expect(hardware).toHaveTextContent('업무 chat 측정 곡선운영점 30토큰/초(비교 화면의 운영점)')
    expect(hardware).toHaveTextContent('근사값: 측정 길이 1,024·1,024토큰과 업무 길이가 다르다')
  })

  it('결론이 달라지는 조건 절에 하드웨어 대안별 충족 여부와 측정 처리량을 요약 카드와 같은 문장으로 표시한다', async () => {
    // Act
    await renderReport(selectedHardware())

    // Assert
    const list = within(section('결론이 달라지는 조건')).getByRole('list', {
      name: '하드웨어 대안별 전환 조건',
    })
    const [item] = within(list).getAllByRole('listitem')
    expect(item).toHaveTextContent('NeoCloud GPU · B200')
    expect(item).toHaveTextContent('측정 곡선의 처리량은 GPU당 월 2.68B 토큰(근사값)이다.')
  })

  it('하드웨어 대안이 없으면, 하드웨어 대안 항목과 목록을 표시하지 않는다', async () => {
    // Act
    await renderReport()

    // Assert
    expect(screen.queryByRole('group', { name: /^하드웨어 대안:/ })).toBeNull()
    expect(screen.queryByRole('list', { name: '하드웨어 대안별 전환 조건' })).toBeNull()
  })
})

describe('ReportView 근거 보기', () => {
  it('근거 보기를 연결하지 않으면 조작 요소 없이 문서만 표시한다', async () => {
    // Arrange
    const { report } = await reportFixture()

    // Act
    render(<ReportView report={report} />)

    // Assert
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('근거 보기를 연결하면 핵심 지표, 기간별 비용, 업무 행에 근거 보기 버튼을 두고 대상을 전달한다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const onShowEvidence = vi.fn()
    const user = userEvent.setup()
    render(<ReportView report={report} onShowEvidence={onShowEvidence} />)

    // Act
    await user.click(screen.getByRole('button', { name: '기준안 대비 차이 근거 보기' }))
    await user.click(screen.getByRole('button', { name: '선택 조합 기간별 비용 근거 보기' }))
    await user.click(
      screen.getByRole('button', { name: '업무 analysis · GPU 임대 금액 근거 보기' }),
    )

    // Assert
    expect(onShowEvidence.mock.calls).toEqual([
      ['difference'],
      ['selected'],
      [{ workloadId: 'analysis' }],
    ])
  })
  it('예시 조직으로 계산한 보고서는 용지 머리에 예시 표시를 둔다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const example = { ...report, summary: { ...report.summary, exampleOrganization: true } }

    // Act
    render(<ReportView report={example} />)

    // Assert
    expect(within(screen.getByRole('article')).getByText('예시 조직 기준')).toBeInTheDocument()
  })
})
