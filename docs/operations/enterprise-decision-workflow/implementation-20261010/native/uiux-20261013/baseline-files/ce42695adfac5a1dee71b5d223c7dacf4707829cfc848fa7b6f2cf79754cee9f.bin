import { describe, expect, it, vi } from 'vitest'
import { DecisionPortfolioApiClient } from '@/infrastructure/api-client/decision-portfolio-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'

describe('저장 조합 읽기 API client', () => {
  it('자료 모드·고정 평가·비교 지문·목록 cursor·취소 신호를 같은 GET에 전달한다', async () => {
    const dto = decisionPortfolioUiFixture(),
      api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.fn().mockResolvedValue(dto),
      controller = new AbortController()
    api.request = request
    await new DecisionPortfolioApiClient(api).read(
      dto,
      dto.portfolio.identity.id,
      { id: dto.evaluation!.id, fingerprint: dto.evaluation!.document.fingerprint },
      { id: dto.evaluations.items[1]!.id, fingerprint: 'e'.repeat(64) },
      controller.signal,
      'opaque-cursor',
    )
    const [path, options] = request.mock.calls[0]!
    const query = new URL(path, 'http://localhost').searchParams
    expect(query.get('dataMode')).toBe('demo')
    expect(query.get('evaluationId')).toBe(dto.evaluation!.id)
    expect(query.get('comparisonFingerprint')).toBe('e'.repeat(64))
    expect(query.get('cursor')).toBe('opaque-cursor')
    expect(options.signal).toBe(controller.signal)
    expect(options.method).toBeUndefined()
  })
  it('평가 없는 비교와 잘못된 대상 ID를 서버 요청 전에 거부한다', () => {
    const dto = decisionPortfolioUiFixture(),
      api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.fn()
    api.request = request
    const client = new DecisionPortfolioApiClient(api)
    expect(() =>
      client.read(dto, dto.portfolio.identity.id, undefined, {
        id: dto.evaluation!.id,
        fingerprint: 'a'.repeat(64),
      }),
    ).toThrow('주 평가')
    expect(() => client.read(dto, 'bad-id')).toThrow('식별자')
    expect(request).not.toHaveBeenCalled()
  })
})
