import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ModelCatalogDto, ModelCatalogQuery } from '@/application/dtos/model-catalog'
import { ApplicationError, failure, success, valueOrThrow, type Result } from '@/application/errors'
import { CatalogScreen, type CatalogServices } from '@/presentation/components/catalog-screen'
import { catalogLister } from '../../../support/presentation'

const RELEASE_ID = 'synthetic-release'

function setup(listModelCatalog?: CatalogServices['listModelCatalog']) {
  const lister = catalogLister()
  const list = vi.fn(listModelCatalog ?? ((query: ModelCatalogQuery) => lister.execute(query)))
  render(
    <CatalogScreen
      services={{ listModelCatalog: list }}
      releaseId={RELEASE_ID}
      crossoverHref="/crossover?s=abc"
    />,
  )
  return { list, user: userEvent.setup() }
}

async function modelTable() {
  return screen.findByRole('table', { name: '모델 목록' })
}

async function modelNames(): Promise<string[]> {
  const table = await modelTable()
  return within(table)
    .getAllByRole('button')
    .map((button) => button.textContent ?? '')
}

/** 모델 목록 파일을 불러오지 못한 결과다. */
function unavailable(): Promise<Result<ModelCatalogDto>> {
  return Promise.resolve(
    failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '불러오지 못했다')),
  )
}

function filterButton(group: string, name: string) {
  return within(screen.getByRole('group', { name: group })).getByRole('button', { name })
}

/** 결과를 직접 정하는 조회 함수다. resolve를 호출할 때까지 조회가 끝나지 않는다. */
function deferred() {
  let resolve: (value: Result<ModelCatalogDto>) => void = () => undefined
  const promise = new Promise<Result<ModelCatalogDto>>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

describe('CatalogScreen 모델 목록', () => {
  it('목록 위에 가격 기준일과 검증 상태를 표시하고 수집 가격이 없으면 그 사실을 표시한다', async () => {
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    setup(async () => success(base))
    const asOf = within(await screen.findByRole('region', { name: '가격 기준일' }))
    expect(asOf.getByText(base.release.title, { exact: false })).toBeInTheDocument()
    expect(asOf.getByText(base.release.priceAsOf, { exact: false })).toBeInTheDocument()
    expect(
      asOf.getByText(base.release.verification === 'verified' ? '가격 확인' : '검증 전'),
    ).toBeInTheDocument()
    expect(asOf.getByText('수집 가격 없음')).toBeInTheDocument()
  })
  it('수집 가격이 있으면 가장 최근 확인일을 서울 시간 날짜로 표시한다', async () => {
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    const observed = (observedAt: string | null) => ({
      provider: 'OpenRouter',
      channel: 'openrouter',
      region: null,
      conditions: {},
      effectiveFrom: null,
      effectiveUntil: null,
      effectiveDateStatus: 'unknown' as const,
      observedAt,
      sourceUrls: ['https://openrouter.ai/api/v1/models'],
      priceRevisionIds: ['revision'],
      inputPerMillion: { amount: '2', currency: 'USD' },
      outputPerMillion: { amount: '10', currency: 'USD' },
    })
    const [first, second, ...rest] = base.models
    setup(async () =>
      success({
        ...base,
        models: [
          { ...first!, observedPrices: [observed('2026-10-03T00:46:56.882Z'), observed(null)] },
          // UTC 10-09 16:00은 서울 시간으로 10-10 01:00이다.
          { ...second!, observedPrices: [observed('2026-10-09T16:00:00.000Z')] },
          ...rest,
        ],
      }),
    )
    const asOf = within(await screen.findByRole('region', { name: '가격 기준일' }))
    expect(asOf.getByText('2026-10-10 (서울 시간)')).toBeInTheDocument()
    expect(asOf.queryByText('수집 가격 없음')).toBeNull()
  })
  it('수집 단가만 있는 최신 모델은 없음 대신 수집 가격과 계산 미확정을 표시한다', async () => {
    const base = valueOrThrow(await catalogLister().execute())
    const original = base.models[0]!
    const { listPrice: _listPrice, ...unpriced } = original
    void _listPrice
    const model = {
      ...unpriced,
      qualityTier: null,
      tokenPrices: [],
      priceAgreement: 'none' as const,
      observedPrices: [
        {
          provider: 'OpenRouter',
          channel: 'openrouter',
          region: null,
          conditions: {},
          effectiveFrom: null,
          effectiveUntil: null,
          effectiveDateStatus: 'unknown' as const,
          observedAt: '2026-10-03T00:46:56.882Z',
          sourceUrls: ['https://openrouter.ai/api/v1/models'],
          priceRevisionIds: ['input-revision', 'output-revision'],
          inputPerMillion: { amount: '2', currency: 'USD' },
          outputPerMillion: { amount: '10', currency: 'USD' },
        },
      ],
    }
    setup(async () => success({ ...base, models: [model] }))
    const row = within(await modelTable()).getByRole('row', { name: new RegExp(original.name) })
    expect(row).toHaveTextContent('$2')
    expect(row).toHaveTextContent('$10')
    expect(row).toHaveTextContent('수집 가격')
    expect(row).not.toHaveTextContent('기록 없음')
  })
  it('등급과 가중치 공개 여부가 미확인이면 그 상태를 표시한다', async () => {
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    setup(async () =>
      success({
        ...base,
        schemaVersion: 3,
        models: [{ ...base.models[0]!, qualityTier: null, weights: null }],
      }),
    )
    const table = await modelTable()
    expect(within(table).getByText('등급 미분류')).toBeInTheDocument()
    expect(within(table).getByText(/가중치 공개 여부 미확인/)).toBeInTheDocument()
  })

  it('대표 단가의 조건이 여러 개면 가격 자리에 조건 선택을 표시하고 기록 용도를 설명한다', async () => {
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    const { listPrice: _listPrice, ...alpha } = base.models[0]!
    expect(_listPrice).toBeDefined()
    const modern: ModelCatalogDto = {
      ...base,
      schemaVersion: 2,
      models: [
        {
          ...alpha,
          priceSelectionRequired: true,
          priceAgreement: 'none',
          tokenPrices: alpha.tokenPrices.map((price) => ({
            ...price,
            recordPurpose: 'historical',
            priceRevisionId: null,
          })),
        },
      ],
    }
    setup(() => Promise.resolve(success(modern)))
    const row = within(await modelTable()).getAllByRole('row')[1]!
    expect(within(row).getAllByText('조건 선택')).toHaveLength(2)
    expect(screen.getByText('채널·리전·가격 조건을 정한 뒤 계산 단가를 선택한다.')).toBeVisible()
    expect(screen.getAllByText('정보용 과거 기록').length).toBeGreaterThan(0)
    expect(
      screen.getByText(
        '과거 기록과 묶음 평균은 정보용으로 표시하고, 현재 계산 가격의 일치 여부에서 제외한다.',
      ),
    ).toBeVisible()
  })

  it('모델 목록을 모델 단가표 순서로 표시하고, 표시한 모델 수와 단가 기록 불일치 수를 알린다', async () => {
    // Act
    const { list } = setup()

    // Assert
    const table = await modelTable()
    expect(list).toHaveBeenCalledWith({ releaseId: RELEASE_ID })
    expect(await modelNames()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'])
    const alpha = within(table).getAllByRole('row')[1]
    expect(alpha).toHaveTextContent('Open Lab · 공개 가중치')
    expect(
      within(alpha as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Balanced', '$0.10', '$0.30', 'APIGPU', '일치(2건)'])
    expect(screen.getByRole('status')).toHaveTextContent(
      '모델 4개 중 4개 표시 · 단가 기록 불일치 1개',
    )
    expect(screen.getByText('테스트용 합성 모델 목록이다.')).toBeInTheDocument()
    // 목록 단가는 문맥 막대의 표시 통화와 관계없이 기준정보 통화로 표시한다는 사실을 알린다.
    expect(screen.getByText(/^입력 단가와 출력 단가는/)).toHaveTextContent(
      '목록의 단가는 기준정보 통화(USD)로 표시하며, 표시 통화를 원화로 바꿔도 환산하지 않는다.',
    )
  })

  it('검색어로 모델 이름·회사·별칭을 찾고, 표시한 모델 수를 알린다(2D 6-3)', async () => {
    // Arrange
    const { user } = setup()
    await modelTable()

    // Act
    await user.type(screen.getByRole('searchbox', { name: '모델 검색' }), 'gam')

    // Assert
    expect(await modelNames()).toEqual(['Gamma'])
    expect(screen.getByRole('status')).toHaveTextContent('모델 4개 중 1개 표시')
  })

  it('검색 결과가 없으면 빈 목록 안내를 표시한다(2D 6-3)', async () => {
    // Arrange
    const { user } = setup()
    await modelTable()

    // Act
    await user.type(screen.getByRole('searchbox', { name: '모델 검색' }), '없는 모델')

    // Assert
    expect(screen.queryByRole('table', { name: '모델 목록' })).not.toBeInTheDocument()
    expect(screen.getByText('조건에 맞는 모델이 없다.', { exact: false })).toBeInTheDocument()
  })

  it('입력 단가 낮은 순으로 정렬하고, 단가가 없는 모델은 마지막에 둔다(2D 6-3)', async () => {
    // Arrange
    const catalog = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    const expected = [...catalog.models]
      .sort((left, right) => {
        const a = left.listPrice ? Number(left.listPrice.inputPerMillion.amount) : Infinity
        const b = right.listPrice ? Number(right.listPrice.inputPerMillion.amount) : Infinity
        return a - b
      })
      .map((model) => model.name)
    const { user } = setup()
    await modelTable()

    // Act
    await user.selectOptions(screen.getByRole('combobox', { name: '정렬' }), '입력 단가 낮은 순')

    // Assert
    expect(await modelNames()).toEqual(expected)
  })

  it('공급업체별 가격이 있으면 상세에 비교표를 표시한다(2D 6-3)', async () => {
    // Arrange
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    const withVendors: ModelCatalogDto = {
      ...base,
      models: base.models.map((model, index) =>
        index !== 0
          ? model
          : {
              ...model,
              vendorPrices: {
                modelId: model.id,
                lowestKey: 'Groq',
                currentKey: null,
                rows: [
                  {
                    key: 'Groq',
                    provider: 'Groq',
                    vendorChannel: 'direct',
                    quantization: null,
                    serviceTier: 'standard',
                    priceKind: 'list',
                    region: null,
                    inputPerMillion: '0.1',
                    outputPerMillion: '0.3',
                    blendedPerMillion: '0.15',
                    checkedOn: '2026-09-28',
                    freshness: 'fresh',
                    label: 'list',
                    isLowest: true,
                    isCurrent: false,
                    revisionIds: ['groq-input', 'groq-output'],
                  },
                ],
              },
            },
      ),
    }

    // Act
    setup(async () => success(withVendors))

    // Assert
    const table = await screen.findByRole('table', { name: '공급업체별 가격' })
    expect(table).toHaveTextContent('Groq')
    expect(table).toHaveTextContent('최저가')
  })

  it('비교표 행에서 이 공급업체 가격으로 계산을 선택하고, 선택한 행을 현재 계산 가격으로 표시하며 해제할 수 있다(2D 7-5)', async () => {
    // Arrange
    const base = valueOrThrow(await catalogLister().execute({ releaseId: RELEASE_ID }))
    const row = (provider: string, revision: string, isCurrent: boolean) => ({
      key: provider,
      provider,
      vendorChannel: 'direct' as const,
      quantization: null,
      serviceTier: 'standard' as const,
      priceKind: 'list' as const,
      region: null,
      inputPerMillion: '0.1',
      outputPerMillion: '0.3',
      blendedPerMillion: '0.15',
      checkedOn: '2026-09-28',
      freshness: 'fresh' as const,
      label: 'list' as const,
      isLowest: false,
      isCurrent,
      revisionIds: [`${revision}-input`, `${revision}-output`],
      selectableOptions: [{ optionId: 'api-balanced', priceRevisionId: `${revision}-input` }],
    })
    const catalog: ModelCatalogDto = {
      ...base,
      models: base.models.map((model, index) =>
        index !== 0
          ? model
          : {
              ...model,
              vendorPrices: {
                modelId: model.id,
                lowestKey: null,
                currentKey: 'OpenAI',
                rows: [row('OpenAI', 'openai', true), row('Groq', 'groq', false)],
              },
            },
      ),
    }
    const onSelect = vi.fn()
    const onClear = vi.fn()
    const user = userEvent.setup()
    const view = (selections: readonly { optionId: string; priceRevisionId: string }[]) => (
      <CatalogScreen
        services={{ listModelCatalog: async () => success(catalog) }}
        releaseId={RELEASE_ID}
        crossoverHref="/crossover?s=abc"
        vendorChoice={{ selections, onSelect, onClear }}
      />
    )
    const { rerender } = render(view([]))
    const table = await screen.findByRole('table', { name: '공급업체별 가격' })
    const groq = () => within(table).getByRole('row', { name: /Groq/ })
    const openai = () => within(table).getByRole('row', { name: /OpenAI/ })

    // Act
    await user.click(within(groq()).getByRole('button', { name: '이 공급업체 가격으로 계산' }))

    // Assert
    expect(onSelect).toHaveBeenCalledWith([
      { optionId: 'api-balanced', priceRevisionId: 'groq-input' },
    ])
    expect(openai()).toHaveTextContent('현재 계산 가격')

    // Act: 선택을 반영한 시나리오로 다시 그린 뒤, 선택을 해제한다.
    rerender(view([{ optionId: 'api-balanced', priceRevisionId: 'groq-input' }]))
    await user.click(within(groq()).getByRole('button', { name: '기본 가격으로 계산' }))

    // Assert
    expect(groq()).toHaveTextContent('현재 계산 가격')
    expect(openai()).not.toHaveTextContent('현재 계산 가격')
    expect(onClear).toHaveBeenCalledWith(['api-balanced'])
  })

  it('처음에는 첫 모델의 상세를 표시하고, 모델을 고르면 그 모델의 상세로 바꾼다', async () => {
    // Arrange
    const { user } = setup()
    const table = await modelTable()
    expect(screen.getByRole('region', { name: 'Alpha' })).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: 'Alpha' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // Act
    await user.click(within(table).getByRole('button', { name: 'Beta' }))

    // Assert
    const detail = screen.getByRole('region', { name: 'Beta' })
    expect(within(table).getByRole('button', { name: 'Beta' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(table).getByRole('button', { name: 'Alpha' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(detail).toHaveTextContent('Closed Co · 비공개 · Flagship 등급')
    expect(detail).toHaveTextContent('다른 표기: Vendor Beta')
    expect(screen.queryByRole('region', { name: 'Alpha' })).not.toBeInTheDocument()
  })

  it('상세에 채널별 단가 비교 표와 단가 기록 불일치 안내를 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(within(await modelTable()).getByRole('button', { name: 'Beta' }))

    // Act
    const detail = screen.getByRole('region', { name: 'Beta' })
    const prices = within(detail).getByRole('table', { name: '채널별 단가 비교' })

    // Assert
    const rows = within(prices).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(6)
    expect(rows[2]).toHaveTextContent('모델 조사표')
    expect(rows[2]).toHaveTextContent('원문 표기: Vendor Beta')
    expect(rows[2]).toHaveTextContent('입력 $0.50 · 출력 $2.50')
    expect(rows[4]).toHaveTextContent('팀 좌석 구독')
    expect(rows[4]).toHaveTextContent('월 결제 · 좌석당 월 · 최소 5석')
    expect(within(detail).getByRole('note')).toHaveTextContent(
      '단가 기록 불일치: 워크북 시트의 토큰 단가 기록 3건이 서로 다르다.',
    )
    expect(within(detail).getByRole('link', { name: '전환 지점 화면에서 비교' })).toHaveAttribute(
      'href',
      '/crossover?s=abc',
    )
  })

  it('상세에 공통 지표를 측정 항목, 값, 출처, 측정일로 표시하고 측정일이 없으면 미기재로 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(within(await modelTable()).getByRole('button', { name: 'Beta' }))

    // Act
    const detail = screen.getByRole('region', { name: 'Beta' })
    const metrics = within(detail).getByRole('table', { name: '공통 지표' })

    // Assert
    expect(
      within(metrics)
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .map((cell) => cell.textContent),
        ),
    ).toEqual([
      ['80%', 'Research!P2', '2026-05-01'],
      ['50 tokens/s', 'Models!K2', '미기재'],
    ])
    expect(
      within(metrics).getByRole('rowheader', { name: '벤치마크 · SWE-Bench Verified' }),
    ).toBeInTheDocument()
    expect(within(detail).getByText(/모델 사이의 순위로 사용하지 않는다/)).toBeInTheDocument()
  })

  it('상세에 모델 조사 기록과 모델을 사용하는 대시보드 대안을 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await user.click(within(await modelTable()).getByRole('button', { name: 'Beta' }))

    // Act
    const detail = screen.getByRole('region', { name: 'Beta' })

    // Assert
    const options = within(detail).getByRole('list', { name: '이 모델을 사용하는 대시보드 대안' })
    expect(
      within(options)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['API api-flagship · API', '팀 좌석 구독 · 좌석 구독'])
    expect(within(detail).getByText('Beta 설명')).not.toBeVisible()
    await user.click(within(detail).getByText('Vendor Beta 조사 기록'))
    expect(within(detail).getByText('Beta 설명')).toBeVisible()
    expect(within(detail).getByText('추론')).toBeVisible()
  })
})

describe('CatalogScreen 필터', () => {
  it('필터를 바꾸면 조건을 유스케이스에 전달하고 결과만 표시한다', async () => {
    // Arrange
    const { list, user } = setup()
    await modelTable()

    // Act
    await user.click(
      within(screen.getByRole('group', { name: '공급 채널' })).getByRole('button', {
        name: 'GPU',
      }),
    )

    // Assert
    await waitFor(async () => expect(await modelNames()).toEqual(['Alpha']))
    expect(list).toHaveBeenLastCalledWith({ releaseId: RELEASE_ID, channel: 'gpu' })
    expect(screen.getByRole('status')).toHaveTextContent('모델 4개 중 1개 표시')
    expect(
      within(screen.getByRole('group', { name: '공급 채널' })).getByRole('button', {
        name: 'GPU',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('여러 필터를 함께 적용하고, 전체를 고르면 그 조건을 뺀다', async () => {
    // Arrange
    const { list, user } = setup()
    await modelTable()
    const tier = screen.getByRole('group', { name: '품질 등급' })
    const weights = screen.getByRole('group', { name: '공개 여부' })

    // Act
    await user.click(within(tier).getByRole('button', { name: 'Basic' }))
    await user.click(within(weights).getByRole('button', { name: '공개 가중치' }))
    await waitFor(async () => expect(await modelNames()).toEqual(['Gamma']))
    await user.click(within(tier).getByRole('button', { name: '전체' }))

    // Assert
    await waitFor(async () => expect(await modelNames()).toEqual(['Alpha', 'Gamma']))
    expect(list).toHaveBeenLastCalledWith({ releaseId: RELEASE_ID, weights: 'open' })
  })

  it('표시하던 모델이 필터 결과에 없으면 결과의 첫 모델을 표시한다', async () => {
    // Arrange
    const { user } = setup()
    await modelTable()

    // Act
    await user.click(
      within(screen.getByRole('group', { name: '공급 채널' })).getByRole('button', {
        name: '좌석 구독',
      }),
    )

    // Assert
    expect(await screen.findByRole('region', { name: 'Beta' })).toBeInTheDocument()
  })

  it('조건에 맞는 모델이 없으면 안내하고 상세를 표시하지 않는다', async () => {
    // Arrange
    const { user } = setup()
    await modelTable()

    // Act
    await user.click(
      within(screen.getByRole('group', { name: '품질 등급' })).getByRole('button', {
        name: 'Flagship',
      }),
    )
    await user.click(
      within(screen.getByRole('group', { name: '공급 채널' })).getByRole('button', {
        name: 'GPU',
      }),
    )

    // Assert
    expect(await screen.findByText('조건에 맞는 모델이 없다. 필터를 바꾼다.')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '모델 목록' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^(Alpha|Beta|Gamma|Delta)$/ })).toBeNull()
  })

  it('늦게 도착한 이전 조회 결과는 표시하지 않는다', async () => {
    // Arrange
    const lister = catalogLister()
    const first = deferred()
    const { user } = setup((query) =>
      query.channel === undefined ? first.promise : lister.execute(query),
    )

    // Act
    await user.click(
      within(screen.getByRole('group', { name: '공급 채널' })).getByRole('button', {
        name: 'GPU',
      }),
    )
    await waitFor(async () => expect(await modelNames()).toEqual(['Alpha']))
    first.resolve(await lister.execute({ releaseId: RELEASE_ID }))

    // Assert
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(await modelNames()).toEqual(['Alpha'])
  })
})

describe('CatalogScreen 연결하지 않은 이름과 오류', () => {
  it('모델에 연결하지 않은 이름을 사유, 기록한 단가, 대시보드 대안, 원본 위치와 함께 표시한다', async () => {
    // Act
    setup()
    await modelTable()

    // Assert
    const section = screen.getByRole('region', { name: '모델에 연결하지 않은 이름' })
    const rows = within(within(section).getByRole('table', { name: '모델에 연결하지 않은 이름' }))
      .getAllByRole('row')
      .slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Omega 7B')
    expect(rows[0]).toHaveTextContent('비용 분석표 입력 $0.02 · 출력 $0.04')
    expect(rows[0]).toHaveTextContent('API api-balanced, GPU 임대')
    expect(rows[0]).toHaveTextContent('모델 단가표에 없다.')
    expect(rows[0]).toHaveTextContent('Cost!G3:H3')
    expect(rows[1]).toHaveTextContent('Alpha and Beta')
    expect(rows[1]).toHaveTextContent('Research!C3:O3')
    // 연결하지 않은 이름은 모델 목록과 모델 상세 다음에 두어, 넓은 화면에서 두 영역 아래의 전체 폭을 사용한다.
    const detail = screen.getByRole('region', { name: 'Alpha' })
    expect(detail.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  })

  it('모델 목록 파일을 불러오지 못하면 사유를 알리고, 다시 불러오면 목록을 표시한다', async () => {
    // Arrange
    const lister = catalogLister()
    let calls = 0
    const { user } = setup((query) => {
      calls += 1
      return calls === 1
        ? Promise.resolve(
            failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '불러오지 못했다')),
          )
        : lister.execute(query)
    })

    // Act
    const alert = await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }))

    // Assert
    expect(alert).toHaveTextContent(
      '모델 목록 파일을 불러오지 못했다. 네트워크 연결을 확인한 뒤 다시 불러온다.',
    )
    expect(await modelNames()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // 누른 버튼이 오류 영역과 함께 사라지므로, 초점을 문서 처음이 아니라 다시 표시한 모델 목록 표로 옮긴다.
    await waitFor(() => expect(screen.getByRole('table', { name: '모델 목록' })).toHaveFocus())
  })

  it('다시 불러와도 실패하면 초점을 다시 표시한 다시 불러오기 버튼으로 옮긴다', async () => {
    // Arrange
    const { user } = setup(() =>
      Promise.resolve(
        failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '불러오지 못했다')),
      ),
    )
    await screen.findByRole('alert')

    // Act
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }))

    // Assert
    await waitFor(() => expect(screen.getByRole('button', { name: '다시 불러오기' })).toHaveFocus())
  })

  it('다시 불러오기에 성공한 뒤 필터를 바꾸면 초점을 누른 필터 버튼에 둔다', async () => {
    // Arrange
    const lister = catalogLister()
    let calls = 0
    const { user } = setup((query) => {
      calls += 1
      return calls === 1 ? unavailable() : lister.execute(query)
    })
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }))
    await waitFor(() => expect(screen.getByRole('table', { name: '모델 목록' })).toHaveFocus())
    const gpu = filterButton('공급 채널', 'GPU')

    // Act
    await user.click(gpu)

    // Assert
    await waitFor(async () => expect(await modelNames()).toEqual(['Alpha']))
    expect(gpu).toHaveFocus()
  })

  it('다시 불러온 결과에 모델이 없으면 빈 목록 안내로 초점을 옮긴다', async () => {
    // Arrange: 두 번째 조회부터 조건에 맞는 모델이 없는 결과를 돌려준다.
    const lister = catalogLister()
    let calls = 0
    const { user } = setup((query) => {
      calls += 1
      return calls === 1
        ? unavailable()
        : lister.execute({ ...query, qualityTier: 'flagship', channel: 'gpu' })
    })
    await screen.findByRole('alert')

    // Act
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }))

    // Assert
    await waitFor(() =>
      expect(screen.getByText('조건에 맞는 모델이 없다. 필터를 바꾼다.')).toHaveFocus(),
    )
  })

  it('다시 불러오는 중에 필터를 바꾸면 결과가 도착해도 초점을 누른 필터 버튼에 둔다', async () => {
    // Arrange: 다시 불러오기의 조회는 끝나지 않고, 필터를 바꾼 조회는 바로 끝난다.
    const lister = catalogLister()
    const pending = deferred()
    let calls = 0
    const { user } = setup((query) => {
      calls += 1
      if (calls === 1) {
        return unavailable()
      }
      return calls === 2 ? pending.promise : lister.execute(query)
    })
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '다시 불러오기' }))
    const gpu = filterButton('공급 채널', 'GPU')

    // Act
    await user.click(gpu)

    // Assert
    await waitFor(async () => expect(await modelNames()).toEqual(['Alpha']))
    expect(gpu).toHaveFocus()
  })

  it('목록 유스케이스가 예외를 던지면 불러오는 중 상태에 남지 않고 오류 코드와 새로 고침 안내를 함께 알린다', async () => {
    // Act
    setup(() => Promise.reject(new Error('결함')))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '모델 목록을 불러올 수 없다(UNEXPECTED_ERROR): 예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
  })

  it('그 밖의 오류는 오류 코드와 사유를 함께 알린다', async () => {
    // Act
    setup(() =>
      Promise.resolve(failure(new ApplicationError('RELEASE_NOT_FOUND', '모델 목록이 없다'))),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '모델 목록을 불러올 수 없다(RELEASE_NOT_FOUND): 모델 목록이 없다',
    )
  })
})

describe('CatalogScreen 상세 제목으로 초점 이동', () => {
  /** 모든 요소가 화면 아래(위쪽 2,000px)에 있다고 응답해, 상세가 목록 아래에 있는 좁은 화면을 흉내 낸다. */
  function placeBelowViewport() {
    return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 2000,
      top: 2000,
      bottom: 2030,
      left: 0,
      right: 300,
      width: 300,
      height: 30,
      toJSON: () => ({}),
    })
  }

  it('고른 모델의 상세 제목이 화면 밖에 있으면 제목으로 초점을 옮기고, 같은 모델을 다시 골라도 옮긴다', async () => {
    // Arrange
    const rect = placeBelowViewport()
    const { user } = setup()
    const beta = within(await modelTable()).getByRole('button', { name: 'Beta' })

    try {
      // Act
      await user.click(beta)

      // Assert
      expect(screen.getByRole('heading', { level: 2, name: 'Beta' })).toHaveFocus()

      // Act: 목록으로 돌아가 이미 고른 모델을 키보드로 다시 고른다.
      beta.focus()
      await user.keyboard('{Enter}')

      // Assert
      expect(screen.getByRole('heading', { level: 2, name: 'Beta' })).toHaveFocus()
    } finally {
      rect.mockRestore()
    }
  })

  it('상세 제목이 화면 안에 있으면 초점을 고른 모델 버튼에 둔다', async () => {
    // Arrange
    const { user } = setup()
    const beta = within(await modelTable()).getByRole('button', { name: 'Beta' })

    // Act
    await user.click(beta)

    // Assert
    expect(beta).toHaveFocus()
  })
})
