import { describe, expect, it } from 'vitest'
import { selfHostText } from '@/presentation/view-models/model-performance-table'

describe('selfHostText', () => {
  it('자체 운영 100만 토큰당 비용, 하드웨어, 운영점, 지수 대비 비용을 한 문장으로 표시한다', () => {
    expect(
      selfHostText({
        hardwareName: 'B200',
        operatingPoint: '30',
        costPerMillion: { amount: '0.4213', currency: 'USD' },
        qualityPerCost: '351.2',
        snapshotId: 'inferencex-2026-09-29',
      }),
    ).toBe('$0.421 · B200, 초당 30토큰 · 지수 ÷ 비용 351')
  })

  it('자체 운영 지표가 없으면 빈 표시를 반환한다', () => {
    expect(selfHostText(undefined)).toBe('-')
  })
})
