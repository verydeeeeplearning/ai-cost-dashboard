import { describe, expect, it } from 'vitest'
import type { GpuPriceDto, ModelMetricDto } from '@/application/dtos/model-catalog'
import {
  agreementText,
  channelPriceRows,
  formatUnitPrice,
  gpuUnitText,
  metricLabel,
  tokenPriceText,
} from '@/presentation/view-models/catalog-view'
import { catalogFixture } from '../../../support/presentation'
import { visibleModels } from '@/presentation/view-models/catalog-list'
import type { ObservedModelPriceDto } from '@/application/dtos/model-catalog'

const usd = (amount: string) => ({ amount, currency: 'USD' })

describe('화면에 표시한 입력 단가의 정렬', () => {
  const observed = (amount: string): ObservedModelPriceDto => ({
    provider: 'OpenRouter',
    channel: 'openrouter',
    region: null,
    conditions: {},
    inputPerMillion: usd(amount),
    outputPerMillion: usd('10'),
    priceRevisionIds: ['one'],
    sourceUrls: ['https://openrouter.ai/api/v1/models'],
    observedAt: '2026-10-03T00:46:56Z',
    effectiveFrom: null,
    effectiveUntil: null,
    effectiveDateStatus: 'unknown',
  })
  it('수집 가격 0·5·10을 화면 단가로 정렬하고 미확인·복수 경로는 마지막에 둔다', async () => {
    const { listPrice: _price, ...base } = (await catalogFixture()).models[0]!
    const models = [
      { ...base, id: 'high', observedPrices: [observed('10')] },
      { ...base, id: 'missing' },
      { ...base, id: 'ambiguous', observedPrices: [observed('1'), observed('2')] },
      { ...base, id: 'batch', observedPrices: [observed('5')] },
      { ...base, id: 'free', observedPrices: [observed('0')] },
    ]
    expect(visibleModels(models, '', 'input_price').map((model) => model.id)).toEqual([
      'free',
      'batch',
      'high',
      'missing',
      'ambiguous',
    ])
    expect(models.map((model) => model.id)).toEqual([
      'high',
      'missing',
      'ambiguous',
      'batch',
      'free',
    ])
  })
  it('가격 선택이 필요한 모델은 수집 가격을 임의로 선택해 정렬하지 않는다', async () => {
    const { listPrice: _price, ...base } = (await catalogFixture()).models[0]!
    expect(
      visibleModels(
        [
          {
            ...base,
            id: 'selection',
            priceSelectionRequired: true,
            observedPrices: [observed('0')],
          },
          { ...base, id: 'visible', observedPrices: [observed('5')] },
        ],
        '',
        'input_price',
      ).map((model) => model.id),
    ).toEqual(['visible', 'selection'])
  })
})

describe('formatUnitPrice', () => {
  it.each<[string, string]>([
    ['0.042', '$0.042'],
    ['1.101', '$1.101'],
    ['2.5', '$2.50'],
    ['0.1', '$0.10'],
    ['40.97', '$40.97'],
    ['5', '$5'],
    ['232000', '$232,000'],
  ])('단가 %s는 원문의 소수 자릿수를 줄이지 않고 %s로 표기한다', (amount, expected) => {
    // Act & Assert
    expect(formatUnitPrice(usd(amount))).toBe(expected)
  })
})

describe('단가 문구', () => {
  it('토큰 단가는 입력 단가와 출력 단가를 함께 표기한다', () => {
    // Act
    const text = tokenPriceText({
      source: 'model_price_sheet',
      recordedName: 'Beta',
      inputPerMillion: usd('5'),
      outputPerMillion: usd('2.5'),
    })

    // Assert
    expect(text).toBe('입력 $5 · 출력 $2.50')
  })

  it.each<[string, Partial<GpuPriceDto>, string]>([
    ['임대 GPU 1개 단가', { per: 'gpu', billingUnit: 'gpu_hour' }, 'GPU 1개 시간당'],
    ['임대 GPU 1개 월 단가', { per: 'gpu', billingUnit: 'gpu_month' }, 'GPU 1개 월 단가'],
    [
      '임대 구성 단위 단가',
      { per: 'unit', billingUnit: 'gpu_hour', gpusPerUnit: '8' },
      '구성 단위(GPU 8개) 시간당',
    ],
    [
      '구매 구성 단위 단가',
      { acquisition: 'purchase', per: 'unit', gpusPerUnit: '16' },
      '구성 단위(GPU 16개) 구매가',
    ],
    ['구매 GPU 1개 단가', { acquisition: 'purchase', per: 'gpu' }, 'GPU 1개 구매가'],
  ])('%s의 단위 문구를 만든다', (_case, overrides, expected) => {
    // Arrange
    const price: GpuPriceDto = {
      option: { id: 'gpu', name: 'GPU', channel: 'gpu' },
      recordedName: 'Alpha',
      hosting: 'neocloud',
      hardware: 'A100',
      gpusPerUnit: '1',
      acquisition: 'rental',
      per: 'gpu',
      price: usd('2'),
      ...overrides,
    }

    // Act & Assert
    expect(gpuUnitText(price)).toBe(expected)
  })

  it.each<[Partial<ModelMetricDto>, string]>([
    [{ kind: 'context_window' }, '컨텍스트 창'],
    [{ kind: 'max_output' }, '최대 출력 토큰'],
    [{ kind: 'speed' }, '응답 속도'],
    [{ kind: 'benchmark', label: 'SWE-Bench Verified' }, '벤치마크 · SWE-Bench Verified'],
  ])('공통 지표 %o의 측정 항목 이름은 %s다', (overrides, expected) => {
    // Act & Assert
    expect(
      metricLabel({
        kind: 'speed',
        value: '1',
        recordedName: 'Alpha',
        sourceRef: 'Models!K1',
        ...overrides,
      }),
    ).toBe(expected)
  })
})

describe('모델의 단가 기록 요약과 채널별 단가 행', () => {
  it('GPU 단가 행은 실제 약정 개월과 구성 선납액·월 과금 시간을 표시한다', async () => {
    const model = (await catalogFixture()).models[0]!
    const modern = {
      ...model,
      tokenPrices: [],
      seatPrices: [],
      gpuPrices: [
        {
          ...model.gpuPrices[0]!,
          per: 'unit' as const,
          gpusPerUnit: '8',
          pricingCondition: 'reserved_3_year' as const,
          commitmentMonths: '6',
          upfrontPerUnit: usd('120'),
          billedHoursPerMonth: '720',
        },
      ],
    }
    const row = channelPriceRows(modern)[0]!
    expect(row.unit).toBe('6개월 약정 · 구성 단위(GPU 8개) 시간당')
    expect(row.details).toContain('구성 단위 선납액 $120')
    expect(row.details).toContain('월 과금 시간 720시간')
  })

  it('형식 2는 계산 가격만 일치 여부에 포함하고 기록의 용도를 표시한다', async () => {
    const model = (await catalogFixture()).models[0]!
    const base = model.tokenPrices[0]!
    const modern = {
      ...model,
      priceAgreement: 'single' as const,
      tokenPrices: [
        { ...base, recordPurpose: 'historical' as const, priceRevisionId: null },
        { ...base, recordPurpose: 'bundle_average' as const, priceRevisionId: null },
        {
          ...base,
          source: 'published_price' as const,
          recordPurpose: 'calculation' as const,
          priceRevisionId: 'current-input',
          outputPriceRevisionId: 'current-output',
        },
      ],
    }
    expect(agreementText(modern)).toBe('1건')
    expect(
      channelPriceRows(modern)
        .slice(0, 3)
        .map(({ details }) => details[0]),
    ).toEqual(['정보용 과거 기록', '정보용 묶음 평균', '계산 가격'])
  })

  it('워크북 단가 기록의 일치 여부와 기록 수를 요약한다', async () => {
    // Arrange
    const catalog = await catalogFixture()

    // Act & Assert
    expect(catalog.models.map(agreementText)).toEqual([
      '일치(2건)',
      '불일치(3건)',
      '1건',
      '기록 없음',
    ])
  })

  it('채널별 단가를 API, GPU, 좌석 구독 순서의 행으로 만들고, 단위와 조건을 함께 표기한다', async () => {
    // Arrange
    const catalog = await catalogFixture()
    const [alpha, beta] = catalog.models

    // Act
    const alphaRows = alpha === undefined ? [] : channelPriceRows(alpha)
    const betaRows = beta === undefined ? [] : channelPriceRows(beta)

    // Assert
    expect(
      alphaRows.map(({ channel, record, price, unit }) => [channel, record, price, unit]),
    ).toEqual([
      ['API', '모델 단가표', '입력 $0.10 · 출력 $0.30', '토큰 100만 개당'],
      ['API', '비용 분석표', '입력 $0.10 · 출력 $0.30', '토큰 100만 개당'],
      ['API', 'API api-balanced', '입력 $0.50 · 출력 $1', '토큰 100만 개당'],
      ['GPU', 'GPU 임대', '$2', '온디맨드 · GPU 1개 시간당'],
      ['GPU', 'GPU 임대', '$1', '1년 예약 · GPU 1개 시간당'],
      ['GPU', 'GPU 인스턴스', '$16', '온디맨드 · 구성 단위(GPU 8개) 시간당'],
      ['GPU', 'GPU 구매', '$100,000', '구성 단위(GPU 8개) 구매가'],
    ])
    expect(
      betaRows.map(({ channel, record, price, unit }) => [channel, record, price, unit]),
    ).toEqual([
      ['API', '모델 단가표', '입력 $5 · 출력 $2.50', '토큰 100만 개당'],
      ['API', '비용 분석표', '입력 $0.60 · 출력 $3.60', '토큰 100만 개당'],
      ['API', '모델 조사표', '입력 $0.50 · 출력 $2.50', '토큰 100만 개당'],
      ['API', 'API api-flagship', '입력 $5 · 출력 $10', '토큰 100만 개당'],
      ['좌석 구독', '팀 좌석 구독', '$30', '월 결제 · 좌석당 월 · 최소 5석'],
      ['좌석 구독', '팀 좌석 구독', '$25', '연 결제 · 좌석당 월 · 최소 5석'],
    ])
  })

  it('행의 설명에는 원문의 모델 표기, 대안 구분, 원본 위치, 설명을 담는다', async () => {
    // Arrange
    const [alpha, beta] = (await catalogFixture()).models

    // Act
    const alphaRows = alpha === undefined ? [] : channelPriceRows(alpha)
    const betaRows = beta === undefined ? [] : channelPriceRows(beta)

    // Assert
    expect(alphaRows[1]?.details).toEqual(['Cost!G1:H1', '업무 블록 2개에 기록되어 있다.'])
    expect(alphaRows[2]?.details).toEqual([
      '대시보드 대안',
      '모델 표기: Alpha, Omega 7B',
      'Price!api-balanced',
    ])
    expect(alphaRows[3]?.details).toEqual([
      '대시보드 대안',
      '모델 표기: Alpha, Omega 7B',
      'A100',
      'Gpu!OD',
    ])
    expect(betaRows[2]?.details).toEqual(['원문 표기: Vendor Beta', 'Research!L2:M2'])
  })
})
