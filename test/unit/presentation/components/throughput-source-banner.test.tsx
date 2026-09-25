import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ThroughputSourceBanner } from '@/presentation/components/throughput-source-banner'

describe('ThroughputSourceBanner', () => {
  it('추정값이면 결론이 처리량 가정에 따라 달라질 수 있다고 경고한다', () => {
    // Act
    render(
      <ThroughputSourceBanner
        throughput={{
          tokensPerGpuPerMonth: '2000000000',
          source: 'estimated',
          sourceRef: 'Infra TCO!AD49',
        }}
      />,
    )

    // Assert
    const banner = screen.getByRole('note', { name: '처리량 출처' })
    expect(banner).toHaveAttribute('data-tone', 'warning')
    expect(banner).toHaveTextContent('GPU당 월 처리량 2B 토큰은 추정값이다')
    expect(banner).toHaveTextContent('측정 근거가 없다')
    expect(banner).toHaveTextContent('Infra TCO!AD49')
  })

  it('측정값이면 출처와 측정일을 표시하고 경고하지 않는다', () => {
    // Act
    render(
      <ThroughputSourceBanner
        throughput={{
          tokensPerGpuPerMonth: '4927500000',
          source: 'measured',
          sourceRef: 'InferenceX · Llama 4 Scout · A100 · 50 tok/s/user',
          measuredAt: '2026-09-01',
        }}
      />,
    )

    // Assert
    const banner = screen.getByRole('note', { name: '처리량 출처' })
    expect(banner).toHaveAttribute('data-tone', 'info')
    expect(banner).toHaveTextContent('GPU당 월 처리량 4.93B 토큰은 측정값이다')
    expect(banner).toHaveTextContent('출처 InferenceX · Llama 4 Scout · A100 · 50 tok/s/user')
    expect(banner).toHaveTextContent('측정일 2026-09-01')
    expect(banner).not.toHaveTextContent('측정 근거가 없다')
  })

  it('출처나 측정일이 없는 측정값은 없다고 표시한다', () => {
    // Act
    render(
      <ThroughputSourceBanner
        throughput={{ tokensPerGpuPerMonth: '4927500000', source: 'measured' }}
      />,
    )

    // Assert
    expect(screen.getByRole('note', { name: '처리량 출처' })).toHaveTextContent(
      '출처 기록 없음 · 측정일 기록 없음',
    )
  })
})
