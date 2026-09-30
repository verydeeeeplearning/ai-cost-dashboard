import { describe, expect, it, vi } from 'vitest'
import {
  ArtificialAnalysisConnector,
  ArtificialAnalysisRequestError,
  type FetchLike,
} from '@/infrastructure/ingestion/artificial-analysis/connector'
import { orderInversions } from '@/infrastructure/ingestion/artificial-analysis/cross-check'

const KEY = 'test-key-value-0123456789'

const body = {
  status: 200,
  data: [
    {
      slug: 'kimi-k2-5',
      name: 'Kimi K2.5',
      evaluations: { artificial_analysis_intelligence_index: 23.5 },
    },
    { slug: 'glm-5-2', name: 'GLM-5.2', evaluations: {} },
  ],
}

describe('ArtificialAnalysisConnector', () => {
  it('키를 x-api-key 머리글로 보내고, 모델별 slug와 지능 지수를 반환하며, 원래 응답을 함께 반환한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () => new Response(JSON.stringify(body)))

    // Act
    const result = await new ArtificialAnalysisConnector({ apiKey: KEY, fetch }).getModels()

    // Assert
    expect(fetch).toHaveBeenCalledWith(
      'https://artificialanalysis.ai/api/v2/data/llms/models',
      expect.objectContaining({ headers: expect.objectContaining({ 'x-api-key': KEY }) }),
    )
    expect(result.models).toEqual([
      { slug: 'kimi-k2-5', name: 'Kimi K2.5', intelligenceIndex: 23.5 },
      { slug: 'glm-5-2', name: 'GLM-5.2', intelligenceIndex: undefined },
    ])
    expect(result.raw).toEqual(body)
  })

  it('키가 없으면 요청하지 않고 오류 코드로 거부한다', async () => {
    const fetch = vi.fn<FetchLike>()

    await expect(
      new ArtificialAnalysisConnector({ apiKey: '', fetch }).getModels(),
    ).rejects.toMatchObject({ code: 'API_KEY_MISSING' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('오류 응답과 네트워크 오류의 문구에 키 값을 포함하지 않는다', async () => {
    const responses = [
      new Response(`invalid key ${KEY}`, { status: 401 }),
      new TypeError(`failed ${KEY}`),
    ]
    for (const response of responses) {
      const fetch = vi.fn<FetchLike>(async () => {
        if (response instanceof Error) throw response
        return response
      })
      const error = await new ArtificialAnalysisConnector({ apiKey: KEY, fetch })
        .getModels()
        .catch((cause: unknown) => cause)
      expect(error).toBeInstanceOf(ArtificialAnalysisRequestError)
      expect(String((error as Error).message)).not.toContain(KEY)
      expect(JSON.stringify(error)).not.toContain(KEY)
    }
  })
})

describe('orderInversions', () => {
  it('두 지수의 순서가 반대인 모델 쌍을 찾고, 한쪽 값이 없거나 같은 값인 쌍은 제외한다', () => {
    // Act
    const inversions = orderInversions([
      { name: 'A', left: 150, right: 30 },
      { name: 'B', left: 140, right: 35 },
      { name: 'C', left: 130, right: 20 },
      { name: 'D', left: 120, right: undefined },
      { name: 'E', left: 130, right: 10 },
    ])

    // Assert
    expect(inversions).toEqual([{ higher: 'A', lower: 'B' }])
  })
})
