import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { OptionOverviewDto } from '@/application/dtos/scenario-overview'
import { OptionConditionsDrawer } from '@/presentation/components/option-conditions-drawer'
import {
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  SEAT_OPTION_WITHOUT_MINIMUM,
  syntheticRelease,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import { hardwareScenario } from '../../../support/hardware-options'
import { mixFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function optionOf(optionId: string, release = syntheticRelease()) {
  const { overview } = await mixFixture(syntheticScenario(), release)
  const option = overview.options.find((item) => item.optionId === optionId)
  if (option === undefined) throw new Error(optionId)
  return option
}

function renderDrawer(option: OptionOverviewDto, workloadName?: (workloadId: string) => string) {
  const onClose = vi.fn()
  render(
    <OptionConditionsDrawer
      option={option}
      onClose={onClose}
      {...(workloadName === undefined ? {} : { workloadName })}
    />,
  )
  return { onClose, dialog: screen.getByRole('dialog', { name: `${option.name} 운영 준비 조건` }) }
}

const rowOf = (dialog: HTMLElement, header: string) =>
  within(dialog).getByRole('row', { name: new RegExp(`^${header}`) })

/** 값 칸의 줄이다. 하드웨어 대안의 긴 값은 좁은 창에서도 출처 열의 폭을 유지하도록 값마다 줄을 나눈다. */
const valueLines = (row: HTMLElement) =>
  within(within(row).getAllByRole('cell')[0] as HTMLElement)
    .getAllByRole('listitem')
    .map((item) => item.textContent)

describe('OptionConditionsDrawer', () => {
  it('필요 인력, 도입 기간, 약정 기간을 값과 원본 위치로 보여주고, 값이 없으면 미확인으로 표시한다', async () => {
    // Arrange
    const option = await optionOf('gpu-rental')

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '필요 인력')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '도입 기간')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('12개월')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('Gpu!R1')
  })

  it('미확인 사유와 약정이 없는 대안을 구분해 표시한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-basic'
          ? {
              ...option,
              readiness: {
                staffFte: { note: '워크북에 인원 수가 없다' },
                commitmentMonths: { value: d('0'), sourceRef: 'Price!api-basic' },
              },
            }
          : option,
      ),
    })
    const option = await optionOf('api-basic', release)

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '필요 인력')).toHaveTextContent('워크북에 인원 수가 없다')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('약정 없음')
  })

  it('모델 전체 목록, 처리 환경, 비용 포함 범위를 함께 보여준다', async () => {
    // Arrange
    const option = await optionOf('api-basic')

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '모델')).toHaveTextContent('model-api-basic')
    expect(rowOf(dialog, '처리 환경')).toHaveTextContent('공급업체 환경')
    expect(rowOf(dialog, '비용 포함 범위')).toHaveTextContent('인력비')
  })

  it('닫기 버튼이나 Escape 키로 닫는다', async () => {
    // Arrange
    const option = await optionOf('gpu-rental')
    const { onClose, dialog } = renderDrawer(option)

    // Act
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    await userEvent.keyboard('{Escape}')

    // Assert
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('OptionConditionsDrawer 최대 응답 속도', () => {
  /** api-basic은 응답 속도 값이 있고, api-balanced는 자료가 없다는 사유만 있는 기준정보다. */
  function releaseWithSpeeds() {
    const base = syntheticRelease()
    return syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-basic'
          ? { ...option, responseSpeed: { value: d('80'), sourceRef: 'Api!S1' } }
          : option.id === 'api-balanced'
            ? { ...option, responseSpeed: { note: '응답 속도 자료가 없다' } }
            : option,
      ),
    })
  }

  it('최대 응답 속도를 값과 원본 위치로 보여준다', async () => {
    // Act
    const { dialog } = renderDrawer(await optionOf('api-basic', releaseWithSpeeds()))

    // Assert
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('80 토큰/초')
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('Api!S1')
  })

  it('값이 없으면 미확인과 사유를 보여준다', async () => {
    // Act
    const { dialog } = renderDrawer(await optionOf('api-balanced', releaseWithSpeeds()))

    // Assert
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('응답 속도 자료가 없다')
  })

  it('처리량 곡선이 없는 GPU 대안은 곡선이 없다는 사유를 보여준다', async () => {
    // Act
    const { dialog } = renderDrawer(await optionOf('gpu-rental'))

    // Assert
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('처리량 측정값 곡선이 없다')
  })
})

describe('OptionConditionsDrawer 좌석형 대안', () => {
  it('결제 방식별 좌석당 월 단가, 적용한 결제 방식, 최소 좌석 수를 원본 위치와 함께 보여준다', async () => {
    // Arrange
    const option = await optionOf('seat-team', releaseWithSeatOption())

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    const price = rowOf(dialog, '좌석당 월 단가')
    expect(
      within(price)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['월 결제 $30', '연 결제 $25(적용)'])
    expect(price).toHaveTextContent('Seat!A')
    expect(rowOf(dialog, '최소 좌석 수')).toHaveTextContent('5석')
    expect(rowOf(dialog, '최소 좌석 수')).toHaveTextContent('Seat!MIN')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent('12개월')
    expect(rowOf(dialog, '약정 기간')).toHaveTextContent(
      '단가 조건(1년 예약)에 따른 연 결제 약정 기간이다',
    )
  })

  it('좌석형 대안의 최대 응답 속도는 미확인이고, 기준정보에 응답 속도 항목이 없다는 사유를 표시한다', async () => {
    // Arrange
    const option = await optionOf('seat-team', releaseWithSeatOption())

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent('미확인')
    expect(rowOf(dialog, '최대 응답 속도')).toHaveTextContent(
      '좌석형 구독은 기준정보에 응답 속도 항목이 없다',
    )
  })

  it('비용 포함 범위에 사용량 한도 초과분을 제외한다고 표시한다', async () => {
    // Arrange
    const option = await optionOf('seat-team', releaseWithSeatOption())

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '비용 포함 범위')).toHaveTextContent('사용량 한도 초과분 제외')
  })

  it('최소 좌석 수가 없으면 적용하지 않는다고 표시하고, 단가가 없는 결제 방식은 미확인으로 표시한다', async () => {
    // Arrange
    const release = releaseWithSeatOption(syntheticRelease(), {
      ...SEAT_OPTION_WITHOUT_MINIMUM,
      prices: SEAT_OPTION_WITHOUT_MINIMUM.prices.filter(({ billing }) => billing === 'monthly'),
    })
    const option = await optionOf('seat-team', release)

    // Act
    const { dialog } = renderDrawer(option)

    // Assert
    expect(rowOf(dialog, '최소 좌석 수')).toHaveTextContent('기준정보에 없음(적용하지 않음)')
    expect(rowOf(dialog, '좌석당 월 단가')).toHaveTextContent('연 결제 미확인(적용)')
  })
})

describe('OptionConditionsDrawer 하드웨어 대안', () => {
  const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1'
  const curveSource =
    'SemiAnalysis InferenceX™ · inferencex-2026-09-29 · b200 sglang mtp fp8 · 1024/1024 · 2026-09-18'

  /** analysis 업무에 응답 속도 목표(50토큰/초)가 있는 시나리오의 B200 대안이다. */
  async function renderHardware() {
    const { overview } = await mixFixture(
      withWorkload(hardwareScenario(), 'analysis', { responseTarget: RESPONSE_TARGET_50 }),
    )
    const option = overview.options.find(({ optionId }) => optionId === 'hw-b200')
    if (option === undefined) throw new Error('hw-b200')
    const workloadName = (workloadId: string) =>
      overview.workloads.find((workload) => workload.workloadId === workloadId)?.name ?? workloadId
    return renderDrawer(option, workloadName)
  }

  it('하드웨어, 호스팅, 임대 단위, 입력한 가격과 출처, 측정 스냅숏을 보여준다', async () => {
    // Act
    const { dialog } = await renderHardware()

    // Assert
    const hardware = rowOf(dialog, '하드웨어와 호스팅')
    expect(valueLines(hardware)).toEqual(['B200', 'NeoCloud', 'GPU 1개 단위 임대'])
    expect(hardware).toHaveTextContent('Alpha-Bench · FP8')
    const price = rowOf(dialog, 'GPU 가격')
    expect(valueLines(price)).toEqual(['$4/GPU·시간', '온디맨드'])
    expect(price).toHaveTextContent('공개 임대 가격 · 2026-09-29 조회')
    expect(price).toHaveTextContent('https://prices.example.com/lambda-b200')
    const source = rowOf(dialog, '측정 출처')
    expect(source).toHaveTextContent('SemiAnalysis InferenceX™')
    expect(source).toHaveTextContent('스냅숏 inferencex-2026-09-29 · 2026-09-29 조회')
  })

  it('업무별 측정 곡선의 운영점, 측정 범위, 근사 여부, 곡선 출처를 보여주고, 공통 응답 속도 행은 두지 않는다', async () => {
    // Act
    const { dialog } = await renderHardware()

    // Assert
    const chat = rowOf(dialog, '업무 chat 측정 곡선')
    expect(valueLines(chat)).toEqual([
      '운영점 30토큰/초(비교 화면의 운영점)',
      '측정 범위 25~90토큰/초',
    ])
    expect(chat).toHaveTextContent('근사값: 측정 길이 1,024·1,024토큰과 업무 길이가 다르다')
    expect(chat).toHaveTextContent(curveSource)
    expect(within(chat).getByRole('link', { name: '측정 실행 기록' })).toHaveAttribute('href', RUN)
    expect(valueLines(rowOf(dialog, '업무 analysis 측정 곡선'))[0]).toBe(
      '운영점 50토큰/초(응답 속도 목표)',
    )
    expect(within(dialog).queryByRole('row', { name: /^최대 응답 속도/ })).toBeNull()
  })
})
