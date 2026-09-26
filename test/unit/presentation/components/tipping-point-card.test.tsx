import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TippingPointDto } from '@/application/dtos/decision-summary'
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
