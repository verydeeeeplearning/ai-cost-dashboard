import { describe, expect, it } from 'vitest'
import {
  decodeHardwareState,
  encodeHardwareState,
} from '@/presentation/view-models/hardware-screen-state'

describe('hardware-screen-state', () => {
  it('지표, 숨긴 하드웨어, 조작 값을 주소 문자열로 바꾸고, 같은 상태로 되돌린다', () => {
    // Arrange
    const state = {
      metric: 'costPerMillion' as const,
      hidden: ['h100', 'mi300x'],
      settings: {
        modelKey: 'qwen3.5',
        operatingPoint: '45',
        hardware: { b200: { entryId: 'lambda-b200', useReference: true, gpusPerUnit: '8' } },
      },
    }

    // Act
    const decoded = decodeHardwareState(encodeHardwareState(state))

    // Assert
    expect(decoded).toEqual(state)
  })

  it('곡선 ID처럼 따옴표와 괄호가 있는 값도 그대로 되돌린다', () => {
    // Arrange
    const curveId = '["qwen3.5","b200","sglang","fp8","mtp",false,"fixed",8192,1024,"2026-09-18"]'

    // Act
    const decoded = decodeHardwareState(
      encodeHardwareState({
        metric: 'throughput',
        hidden: [],
        settings: { hardware: { b200: { curveId } } },
      }),
    )

    // Assert
    expect(decoded.settings?.hardware?.b200?.curveId).toBe(curveId)
  })

  it('기본 상태는 빈 문자열이다', () => {
    // Act
    const text = encodeHardwareState({ metric: 'throughput', hidden: [], settings: {} })

    // Assert
    expect(text).toBe('')
    expect(decodeHardwareState('')).toEqual({})
  })

  it('형식이 잘못된 문자열은 무시하고, 알 수 없는 필드와 형식이 다른 값은 제거한다', () => {
    // Arrange: 주소의 값은 사용자가 바꿀 수 있으므로, 신뢰하지 않는다.
    const crafted = JSON.stringify({
      metric: 'unknown',
      hidden: ['b200', 3, '<script>'],
      settings: {
        modelKey: 42,
        operatingPoint: '30',
        extra: 'x',
        hardware: { b200: { orgQuote: '3.5', curveId: {}, useReference: 'yes' }, x: 'y' },
      },
    })

    // Act
    const broken = decodeHardwareState('{"metric":')
    const notObject = decodeHardwareState('[1,2]')
    const cleaned = decodeHardwareState(crafted)

    // Assert
    expect(broken).toEqual({})
    expect(notObject).toEqual({})
    expect(cleaned).toEqual({
      hidden: ['b200', '<script>'],
      settings: { operatingPoint: '30', hardware: { b200: { orgQuote: '3.5' } } },
    })
  })

  it('가격 지역은 아시아(asia)만 기록하고, 기본값과 알 수 없는 값은 제거한다(아시아 가격 4단계)', () => {
    // Arrange
    const encoded = encodeHardwareState({
      metric: 'throughput',
      hidden: [],
      settings: { priceRegion: 'asia' },
    })

    // Act
    const restored = decodeHardwareState(encoded)
    const unknown = decodeHardwareState(JSON.stringify({ settings: { priceRegion: 'europe' } }))
    const base = decodeHardwareState(JSON.stringify({ settings: { priceRegion: 'default' } }))

    // Assert
    expect(restored).toEqual({ settings: { priceRegion: 'asia' } })
    expect(unknown).toEqual({})
    expect(base).toEqual({})
  })

  it('길이 한도(4,000자)를 넘는 문자열은 무시한다', () => {
    // Act
    const decoded = decodeHardwareState('a'.repeat(4001))

    // Assert
    expect(decoded).toEqual({})
  })
})
