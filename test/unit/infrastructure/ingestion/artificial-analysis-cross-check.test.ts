import { describe, expect, it, vi } from 'vitest'
import {
  ArtificialAnalysisConnector,
  ArtificialAnalysisRequestError,
  type FetchLike,
} from '@/infrastructure/ingestion/artificial-analysis/connector'
import { orderInversions } from '@/infrastructure/ingestion/artificial-analysis/cross-check'

const KEY = 'test-key-value-0123456789'

const body = {
  tier: 'free',
  intelligence_index_version: 5,
  pagination: { page: 1, page_size: 200, total_pages: 1, has_more: false },
  data: [
    {
      id: 'kimi',
      model_creator: { id: 'creator', name: 'Creator' },
      slug: 'kimi-k2-5',
      name: 'Kimi K2.5',
      evaluations: { artificial_analysis_intelligence_index: 23.5 },
    },
    {
      id: 'glm',
      model_creator: { id: 'creator', name: 'Creator' },
      slug: 'glm-5-2',
      name: 'GLM-5.2',
      evaluations: {},
    },
  ],
}

describe('ArtificialAnalysisConnector', () => {
  it('키를 x-api-key 머리글로 보내고, 모델별 slug와 지능 지수를 반환하며, 원래 응답을 함께 반환한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () => new Response(JSON.stringify(body)))

    // Act
    const result = await new ArtificialAnalysisConnector({
      apiKey: KEY,
      fetch,
      lookup: async () => ['20.1.1.1'],
    }).getModels()

    // Assert
    expect(fetch).toHaveBeenCalledWith(
      'https://artificialanalysis.ai/api/v2/language/models/free?page=1',
      expect.objectContaining({ redirect: 'manual' }),
    )
    expect(result.models).toEqual([
      { slug: 'kimi-k2-5', name: 'Kimi K2.5', intelligenceIndex: 23.5 },
      { slug: 'glm-5-2', name: 'GLM-5.2', intelligenceIndex: undefined },
    ])
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get('x-api-key')).toBe(KEY)
    expect(result.raw).toEqual({ pages: [body] })
    expect(result.intelligenceIndexVersion).toBe('5')
  })

  it('모든 페이지를 읽고 null과 0을 구분한다', async () => {
    const first = { ...body, pagination: { ...body.pagination, total_pages: 2, has_more: true } }
    const last = {
      ...body,
      pagination: { ...body.pagination, page: 2, total_pages: 2 },
      data: [
        {
          ...body.data[0],
          id: 'zero',
          slug: 'zero',
          evaluations: { artificial_analysis_intelligence_index: 0 },
        },
        {
          ...body.data[0],
          id: 'null',
          slug: 'null',
          evaluations: { artificial_analysis_intelligence_index: null },
        },
      ],
    }
    const fetch = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response(JSON.stringify(first)))
      .mockResolvedValueOnce(new Response(JSON.stringify(last)))
    const result = await new ArtificialAnalysisConnector({
      apiKey: KEY,
      fetch,
      lookup: async () => ['20.1.1.1'],
    }).getModels()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(
      [1, 2].map(
        (page) => 'https://artificialanalysis.ai/api/v2/language/models/free?page=' + page,
      ),
    )
    expect(result.models.map((row) => row.intelligenceIndex)).toEqual([
      23.5,
      undefined,
      0,
      undefined,
    ])
    expect(result.raw.pages).toEqual([first, last])
  })

  it('페이지 사이의 버전·tier·목록 변경과 중복 모델을 거부한다', async () => {
    const first = { ...body, pagination: { ...body.pagination, total_pages: 2, has_more: true } }
    const last = { ...body, pagination: { ...body.pagination, page: 2, total_pages: 2 }, data: [] }
    for (const invalid of [
      { ...last, intelligence_index_version: 4.3 },
      { ...last, tier: 'other' },
      { ...last, tier: 'pro' },
      { ...last, pagination: { ...last.pagination, total_pages: 3, has_more: true } },
      { ...last, data: body.data },
      { ...last, data: [{ ...body.data[0], id: 'new-id' }] },
      { ...last, pagination: { ...last.pagination, page: 1 } },
    ]) {
      const fetch = vi
        .fn<FetchLike>()
        .mockResolvedValueOnce(new Response(JSON.stringify(first)))
        .mockResolvedValueOnce(new Response(JSON.stringify(invalid)))
      await expect(
        new ArtificialAnalysisConnector({
          apiKey: KEY,
          fetch,
          lookup: async () => ['20.1.1.1'],
        }).getModels(),
      ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    }
  })

  it('후속 페이지 HTTP 실패·잘못된 JSON·반사된 키를 부분 성공으로 반환하지 않는다', async () => {
    const first = { ...body, pagination: { ...body.pagination, total_pages: 2, has_more: true } }
    for (const response of [
      new Response(KEY, { status: 429 }),
      new Response('{'),
      new Response(JSON.stringify({ ...body, echo: KEY })),
    ]) {
      const fetch = vi
        .fn<FetchLike>()
        .mockResolvedValueOnce(new Response(JSON.stringify(first)))
        .mockResolvedValueOnce(response)
      const error = await new ArtificialAnalysisConnector({
        apiKey: KEY,
        fetch,
        lookup: async () => ['20.1.1.1'],
      })
        .getModels()
        .catch((error) => error)
      expect(error).toBeInstanceOf(ArtificialAnalysisRequestError)
      expect(JSON.stringify(error)).not.toContain(KEY)
    }
  })

  it('페이지 한도를 넘는 목록과 잘못된 지수 형식을 거부한다', async () => {
    for (const invalid of [
      { ...body, pagination: { ...body.pagination, total_pages: 101, has_more: true } },
      { ...body, intelligence_index_version: '5' },
      {
        ...body,
        data: [
          { ...body.data[0], evaluations: { artificial_analysis_intelligence_index: '23.5' } },
        ],
      },
    ]) {
      const fetch = vi.fn<FetchLike>(async () => new Response(JSON.stringify(invalid)))
      await expect(
        new ArtificialAnalysisConnector({
          apiKey: KEY,
          fetch,
          lookup: async () => ['20.1.1.1'],
        }).getModels(),
      ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
      expect(fetch).toHaveBeenCalledTimes(1)
    }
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
      const error = await new ArtificialAnalysisConnector({
        apiKey: KEY,
        fetch,
        lookup: async () => ['20.1.1.1'],
      })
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
