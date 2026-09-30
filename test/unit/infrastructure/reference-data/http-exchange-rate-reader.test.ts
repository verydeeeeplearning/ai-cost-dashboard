import { describe, expect, it, vi } from 'vitest'
import { createContainer } from '@/infrastructure/config/container'
import {
  EXCHANGE_RATES_PATH,
  HttpExchangeRateReader,
} from '@/infrastructure/reference-data/http-exchange-rate-reader'

const ITEM = {
  revisionId: '00000000-0000-4000-8000-00000000f001',
  from: 'USD',
  to: 'KRW',
  rate: '1355.4',
  asOf: '2026-09-30',
  provider: 'ECB',
  scope: 'public',
  createdAt: '2026-10-01T00:05:00.000Z',
  stale: false,
}

describe('공개 환율 조회 어댑터(2C 6-4)', () => {
  it('L1의 USD→KRW 최근 개정을 읽고, 응답 항목을 그대로 반환한다', async () => {
    // Arrange
    const fetchJson = vi.fn(async () => ({
      status: 200,
      body: { from: 'USD', to: 'KRW', status: 'available', items: [ITEM] },
    }))

    // Act
    const items = await new HttpExchangeRateReader(fetchJson).list()

    // Assert
    expect(fetchJson).toHaveBeenCalledWith(EXCHANGE_RATES_PATH)
    expect(EXCHANGE_RATES_PATH).toBe('/api/exchange-rates?from=USD&to=KRW&limit=10')
    expect(items).toEqual([ITEM])
  })

  it('실패 응답과 형식이 다른 응답은 예외로 알리고, 자료 없음은 빈 목록이다', async () => {
    // Arrange
    const reader = (status: number, body: unknown) =>
      new HttpExchangeRateReader(async () => ({ status, body }))

    // Act and Assert
    await expect(reader(503, null).list()).rejects.toThrow()
    await expect(reader(200, { items: [{ ...ITEM, rate: 1355.4 }] }).list()).rejects.toThrow()
    await expect(
      reader(200, { from: 'USD', to: 'KRW', status: 'no_data', items: [] }).list(),
    ).resolves.toEqual([])
  })

  it('기준정보를 HTTP로 읽는 배포만 환율 조회를 제공하고, 번들 배포는 제공하지 않는다', () => {
    // Act and Assert
    expect(createContainer({ catalogMode: 'http' }).exchangeRates).not.toBeNull()
    expect(createContainer({ catalogMode: 'bundled' }).exchangeRates).toBeNull()
  })
})
