import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { HardwareTippingPointDto, TippingPointDto } from '@/application/dtos/decision-summary'
import { TippingPointCard } from '@/presentation/components/tipping-point-card'

const names = {
  optionName: (id: string) => `대안 ${id}`,
  periodLabel: (id: string) => `기간 ${id}`,
}

const point = (result: TippingPointDto['result']): TippingPointDto => ({
  selfHostOptionId: 'gpu',
  apiOptionId: 'api',
  periodId: 'Y3',
  monthlyTokens: '142718400000',
  throughput: { tokensPerGpuPerMonth: '2000000000', source: 'estimated' },
  operatingCostPerMonth: { status: 'calculated', value: { amount: '22500', currency: 'USD' } },
  result,
})

describe('TippingPointCard', () => {
  it('자체 운영이 저렴해지는 처리량과 현재 가정을 설명한다', () => {
    // Act
    render(
      <TippingPointCard
        tippingPoint={point({
          status: 'found',
          tokensPerGpuPerMonth: '4200000000',
          selfHostCost: { amount: '60810.4', currency: 'USD' },
          apiCost: { amount: '61383.96', currency: 'USD' },
        })}
        {...names}
      />,
    )

    // Assert
    expect(screen.getByText('GPU당 월 4.2B 토큰')).toBeInTheDocument()
    expect(
      screen.getByText(
        /GPU당 월 처리량이 4.2B 토큰 이상이면 기간 Y3 사용량\(월 143B 토큰\)에서 대안 gpu의 월 비용이 대안 api보다 낮다/,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(/현재 가정은 GPU당 월 2B 토큰\(추정값\)이다/)).toBeInTheDocument()
  })

  it('처리량 곡선을 적용했으면 곡선의 모든 측정점을 같은 비율로 바꾼다는 가정을 알린다', () => {
    // Arrange
    const tippingPoint: TippingPointDto = {
      ...point({
        status: 'found',
        tokensPerGpuPerMonth: '4200000000',
        selfHostCost: { amount: '60810.4', currency: 'USD' },
        apiCost: { amount: '61383.96', currency: 'USD' },
      }),
      throughput: {
        tokensPerGpuPerMonth: '2000000000',
        source: 'measured',
        curve: [{ interactivity: '10', tokensPerGpuPerMonth: '2000000000' }],
      },
    }

    // Act
    render(<TippingPointCard tippingPoint={tippingPoint} {...names} />)

    // Assert
    expect(
      screen.getByText(
        '처리량 곡선이 있으면 곡선의 모든 측정점이 같은 비율로 달라진다고 가정한다.',
      ),
    ).toBeInTheDocument()
  })

  it('처리량 곡선이 없으면 곡선 가정을 알리지 않는다', () => {
    // Act
    render(
      <TippingPointCard
        tippingPoint={point({
          status: 'found',
          tokensPerGpuPerMonth: '4200000000',
          selfHostCost: { amount: '60810.4', currency: 'USD' },
          apiCost: { amount: '61383.96', currency: 'USD' },
        })}
        {...names}
      />,
    )

    // Assert
    expect(screen.queryByText(/처리량 곡선이 있으면/)).toBeNull()
  })

  it.each<[TippingPointDto['result'], string]>([
    [{ status: 'not_found', reasonCode: 'FIXED_COST_EXCEEDS' }, '운영 고정비(월 $22.5K)만으로'],
    [{ status: 'not_found', reasonCode: 'MIN_CAPACITY_COST_EXCEEDS' }, 'GPU 최소 단위'],
    [{ status: 'not_found', reasonCode: 'NOT_FOUND_IN_RANGE' }, '탐색 범위'],
    [
      { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] },
      '단가 없음: GPU 단가',
    ],
  ])('처리량 임계값이 없으면 사유를 설명한다: %#', (result, text) => {
    // Act
    render(<TippingPointCard tippingPoint={point(result)} {...names} />)

    // Assert
    expect(screen.getByText('자체 운영 전환 조건 없음')).toBeInTheDocument()
    expect(
      screen.getByText(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
    ).toBeInTheDocument()
  })

  it('비교할 자체 운영 대안이 없으면 안내만 표시한다', () => {
    // Act
    render(<TippingPointCard {...names} />)

    // Assert
    expect(screen.getByText('비교할 GPU 임대 대안이 없다.')).toBeInTheDocument()
  })
})

describe('TippingPointCard 하드웨어 대안', () => {
  const usd = (amount: string) => ({ amount, currency: 'USD' })
  const cost = (amount: string) => ({ status: 'calculated' as const, value: usd(amount) })

  /** 기간 Y3의 월 71.3B 토큰에서 측정 곡선(GPU당 월 20.1B 토큰, 근사값)으로 계산한 하드웨어 대안의 전환 조건이다. */
  const hardware = (
    optionId: string,
    status: HardwareTippingPointDto['status'],
    selfHost: string,
  ): HardwareTippingPointDto => ({
    optionId,
    apiOptionId: 'api',
    periodId: 'Y3',
    monthlyTokens: '71280000000',
    measured: { tokensPerGpuPerMonth: '20098253580', approximated: true },
    selfHostCost: cost(selfHost),
    apiCost: cost('27799.2'),
    operatingCostPerMonth: cost('22500'),
    status,
    result: {
      status: 'found',
      tokensPerGpuPerMonth: '85600000000',
      selfHostCost: usd('27719.5'),
      apiCost: usd('27799.2'),
    },
  })

  const found = point({
    status: 'found',
    tokensPerGpuPerMonth: '4200000000',
    selfHostCost: usd('60810.4'),
    apiCost: usd('61383.96'),
  })

  it('하드웨어 대안마다 충족 여부, 측정 곡선 기준 월 비용, 측정 처리량과 전환 기준을 목록으로 표시한다', () => {
    // Act
    render(
      <TippingPointCard
        tippingPoint={found}
        hardware={[hardware('hw-b200', 'not_met', '48597.5'), hardware('hw-h100', 'met', '14870')]}
        {...names}
      />,
    )

    // Assert
    const list = screen.getByRole('list', { name: '하드웨어 대안별 전환 조건' })
    const [b200, h100] = within(list).getAllByRole('listitem')
    expect(within(b200 as HTMLElement).getByText('대안 hw-b200')).toBeInTheDocument()
    expect(within(b200 as HTMLElement).getByText('미충족')).toBeInTheDocument()
    expect(b200).toHaveTextContent(
      '기간 Y3 사용량(월 71.3B 토큰)에서 측정 곡선 기준 월 비용($48.6K)이 대안 api의 월 비용($27.8K)보다 높다.',
    )
    expect(b200).toHaveTextContent(
      '측정 곡선의 처리량은 GPU당 월 20.1B 토큰(근사값)이다. 전환 기준은 GPU당 월 85.6B 토큰 이상이다.',
    )
    expect(within(h100 as HTMLElement).getByText('충족')).toBeInTheDocument()
    expect(screen.getByText('GPU당 월 4.2B 토큰')).toBeInTheDocument()
  })

  it('하드웨어 대안이 없으면, 하드웨어별 목록이 없다', () => {
    // Act
    render(<TippingPointCard tippingPoint={found} hardware={[]} {...names} />)

    // Assert
    expect(screen.queryByRole('list', { name: '하드웨어 대안별 전환 조건' })).toBeNull()
  })

  it('공통 처리량 가정으로 비교할 GPU 임대 대안이 없어도, 하드웨어 대안이 있으면, 하드웨어별 전환 조건만 표시한다', () => {
    // Act
    render(<TippingPointCard hardware={[hardware('hw-b200', 'not_met', '48597.5')]} {...names} />)

    // Assert
    expect(screen.queryByText('비교할 GPU 임대 대안이 없다.')).toBeNull()
    expect(screen.getByRole('list', { name: '하드웨어 대안별 전환 조건' })).toBeInTheDocument()
  })
})
