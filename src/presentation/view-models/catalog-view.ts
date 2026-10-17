import type { MoneyDto } from '@/application/dtos/common'
import type {
  CatalogModelDto,
  GpuPriceDto,
  ModelMetricDto,
  SeatPriceDto,
  SupplyChannel,
  TokenPriceDto,
} from '@/application/dtos/model-catalog'
import { COPY, PRICING_CONDITION_LABELS, SEAT_BILLING_LABELS } from '@/presentation/copy'

// 모델 목록 화면의 표시 형식이다. 단가는 원문 기록이므로 소수 자릿수를 줄이지 않는다.

const copy = COPY.catalogPage

/** 수집 가격 중 가장 최근에 확인한 시각의 서울 시간 날짜(YYYY-MM-DD)다. 확인 시각이 있는 수집 가격이 없으면 undefined다. */
export function latestObservedPriceDate(
  models: readonly Pick<CatalogModelDto, 'observedPrices'>[],
): string | undefined {
  let latest: number | undefined
  for (const model of models) {
    for (const { observedAt } of model.observedPrices ?? []) {
      const time = observedAt === null ? Number.NaN : Date.parse(observedAt)
      if (!Number.isNaN(time) && (latest === undefined || time > latest)) latest = time
    }
  }
  if (latest === undefined) return undefined
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(latest)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** 표에 숫자로 표시하는 단가다. 복수 경로·선택 필요 상태에서 가격을 임의로 결정하지 않는다. */
export function displayedTokenPriceMoney(
  model: Pick<CatalogModelDto, 'listPrice' | 'observedPrices' | 'priceSelectionRequired'>,
  dimension: 'inputPerMillion' | 'outputPerMillion',
): MoneyDto | undefined {
  if (model.listPrice !== undefined) return model.listPrice[dimension]
  if (model.priceSelectionRequired || model.observedPrices?.length !== 1) return undefined
  return model.observedPrices[0]?.[dimension]
}

/** 목록의 표시 단가다. 수집 값은 계산 대표 단가를 변경하지 않고 표시한다. */
export function displayTokenPrice(
  model: Pick<CatalogModelDto, 'listPrice' | 'observedPrices' | 'priceSelectionRequired'>,
  dimension: 'inputPerMillion' | 'outputPerMillion',
): { readonly text: string; readonly observed: boolean } {
  if (model.listPrice !== undefined)
    return { text: formatUnitPrice(model.listPrice[dimension]), observed: false }
  if (model.priceSelectionRequired) return { text: copy.table.selectPrice, observed: false }
  const observations = model.observedPrices ?? []
  if (observations.length > 1) return { text: '공급 경로별 확인', observed: true }
  const amount = displayedTokenPriceMoney(model, dimension)
  return {
    text: amount === undefined ? copy.table.noPrice : formatUnitPrice(amount),
    observed: observations.length > 0,
  }
}

/** 모델 상세의 채널별 단가 비교 표의 행 하나다. details는 기록 이름 아래에 작게 표시하는 설명이다. */
export interface ChannelPriceRow {
  readonly key: string
  readonly channel: string
  readonly record: string
  readonly details: readonly string[]
  readonly price: string
  readonly unit: string
}

/**
 * 단가를 원문의 소수 자릿수 그대로 표기한다. 정수는 소수점 이하를 생략하고, 소수는 2자리 이상으로 표기한다.
 * 예를 들어 0.042달러는 '$0.042', 2.5달러는 '$2.50', 232,000달러는 '$232,000'이다.
 */
export function formatUnitPrice(money: MoneyDto): string {
  const fraction = money.amount.split('.')[1] ?? ''
  const digits = fraction.length === 0 ? 0 : Math.max(2, fraction.length)
  // 10진 문자열을 그대로 전달해 부동소수점으로 바꾸지 않고 표기한다.
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(money.amount as `${number}`)
}

export function tokenPriceText(price: TokenPriceDto): string {
  return copy.price.token(
    formatUnitPrice(price.inputPerMillion),
    formatUnitPrice(price.outputPerMillion),
  )
}

/** GPU 단가의 기준 수량과 기간이다. 예를 들어 'GPU 1개 시간당', '구성 단위(GPU 16개) 구매가'다. */
export function gpuUnitText(price: GpuPriceDto): string {
  const quantity = price.per === 'gpu' ? copy.price.perGpu : copy.price.perUnit(price.gpusPerUnit)
  if (price.acquisition === 'purchase') {
    return `${quantity} ${copy.price.purchase}`
  }
  return `${quantity} ${price.billingUnit === 'gpu_month' ? copy.price.perMonth : copy.price.perHour}`
}

export function channelLabel(channel: SupplyChannel): string {
  return copy.channels[channel]
}

/** 형식 1은 워크북 기록, 형식 2는 같은 계산 가격 개정 기록의 일치 여부를 요약한다. */
export function agreementText(model: CatalogModelDto): string {
  if (model.priceAgreement === 'none' && (model.observedPrices?.length ?? 0) > 0)
    return `수집 가격 ${model.observedPrices!.length}개 · 계산 조건 미확인`
  const count = priceRecordCount(model)
  switch (model.priceAgreement) {
    case 'none':
      return copy.agreement.none
    case 'single':
      return copy.agreement.single
    case 'consistent':
      return copy.agreement.consistent(count)
    case 'inconsistent':
      return copy.agreement.inconsistent(count)
  }
}

/** 해당 형식에서 단가의 일치 여부를 확인한 기록 수다. */
export function priceRecordCount(model: CatalogModelDto): number {
  const modern = model.tokenPrices.some(({ recordPurpose }) => recordPurpose !== undefined)
  return model.tokenPrices.filter(({ source, recordPurpose }) =>
    modern ? recordPurpose === 'calculation' : source !== 'deployment_option',
  ).length
}

export function metricLabel(metric: ModelMetricDto): string {
  return metric.kind === 'benchmark' && metric.label !== undefined
    ? copy.benchmark(metric.label)
    : copy.metricKinds[metric.kind]
}

/** 모델 상세의 채널별 단가 비교 표의 행이다. API, GPU, 좌석 구독 순서다. */
export function channelPriceRows(model: CatalogModelDto): ChannelPriceRow[] {
  return [
    ...(model.observedPrices ?? []).map((price, index) => ({
      key: `observed-${index}`,
      channel: channelLabel('api'),
      record: `${price.provider} · ${price.channel}`,
      details: [
        '수집 가격 · 견적 자동 적용 제외',
        price.observedAt === null
          ? '확인 시각 미확인'
          : '확인 시각: ' +
            new Intl.DateTimeFormat('ko-KR', {
              dateStyle: 'short',
              timeStyle: 'short',
              timeZone: 'Asia/Seoul',
            }).format(new Date(price.observedAt)),
        price.effectiveDateStatus === 'unknown'
          ? '가격 적용일 미확인'
          : `적용 기간: ${price.effectiveFrom}~${price.effectiveUntil ?? '종료일 미확인'}`,
        ...(price.conditions.batch ? ['배치 조건'] : []),
        ...(price.conditions.contextTokens === undefined
          ? []
          : [
              `문맥 조건: ${price.conditions.contextTokens.from}~${price.conditions.contextTokens.until ?? '상한 없음'} 토큰`,
            ]),
        ...(price.region === null ? [] : [`지역: ${price.region}`]),
        ...price.sourceUrls,
      ],
      price: `입력 ${price.inputPerMillion === undefined ? '미확인' : formatUnitPrice(price.inputPerMillion)} · 출력 ${price.outputPerMillion === undefined ? '미확인' : formatUnitPrice(price.outputPerMillion)}`,
      unit: copy.price.tokenUnit,
    })),
    ...model.tokenPrices.map((price, index) => tokenRow(model, price, index)),
    ...model.gpuPrices.map((price, index) => gpuRow(model, price, index)),
    ...model.seatPrices.map((price, index) => seatRow(model, price, index)),
  ]
}

function tokenRow(model: CatalogModelDto, price: TokenPriceDto, index: number): ChannelPriceRow {
  const { option } = price
  return {
    key: `api-${index}`,
    channel: channelLabel('api'),
    record: option === undefined ? copy.price.sources[price.source] : option.name,
    details: [
      ...(price.recordPurpose === undefined ? [] : [copy.price.purposes[price.recordPurpose]]),
      ...(option === undefined ? [] : [copy.price.sources.deployment_option]),
      ...recordedNameDetail(model, price.recordedName, option === undefined),
      ...sourceDetails(price),
    ],
    price: tokenPriceText(price),
    unit: copy.price.tokenUnit,
  }
}

function gpuRow(model: CatalogModelDto, price: GpuPriceDto, index: number): ChannelPriceRow {
  const unit = gpuUnitText(price)
  return {
    key: `gpu-${index}`,
    channel: channelLabel('gpu'),
    record: price.option.name,
    details: [
      copy.price.sources.deployment_option,
      ...recordedNameDetail(model, price.recordedName, false),
      price.hardware,
      ...(price.upfrontPerUnit === undefined
        ? []
        : [copy.price.upfrontPerUnit(formatUnitPrice(price.upfrontPerUnit))]),
      ...(price.billedHoursPerMonth === undefined
        ? []
        : [copy.price.billedHoursPerMonth(price.billedHoursPerMonth)]),
      ...sourceDetails(price),
    ],
    price: formatUnitPrice(price.price),
    unit:
      price.commitmentMonths === undefined && price.pricingCondition === undefined
        ? unit
        : joined([
            price.commitmentMonths === undefined
              ? (PRICING_CONDITION_LABELS[price.pricingCondition!] ?? price.pricingCondition!)
              : copy.price.commitmentMonths(price.commitmentMonths),
            unit,
          ]),
  }
}

function seatRow(model: CatalogModelDto, price: SeatPriceDto, index: number): ChannelPriceRow {
  return {
    key: `seat-${index}`,
    channel: channelLabel('seat'),
    record: price.option.name,
    details: [
      copy.price.sources.deployment_option,
      ...recordedNameDetail(model, price.recordedName, false),
      ...sourceDetails(price),
    ],
    price: formatUnitPrice(price.pricePerSeatPerMonth),
    unit: joined([
      SEAT_BILLING_LABELS[price.billing] ?? price.billing,
      copy.price.seatUnit,
      ...(price.minimumSeats === undefined
        ? []
        : [copy.price.minimumSeats(price.minimumSeats.value)]),
    ]),
  }
}

/**
 * 원문의 모델 표기가 모델 이름과 다르면 설명에 표기를 넣는다. 워크북 기록은 원문 표기로, 대시보드 대안은 여러 모델을
 * 함께 적은 모델 표기로 표시한다.
 */
function recordedNameDetail(
  model: CatalogModelDto,
  recordedName: string,
  workbook: boolean,
): string[] {
  if (recordedName === model.name) {
    return []
  }
  return [workbook ? copy.price.recordedName(recordedName) : copy.price.optionModels(recordedName)]
}

function sourceDetails(value: { readonly sourceRef?: string; readonly note?: string }): string[] {
  return [
    ...(value.sourceRef === undefined ? [] : [value.sourceRef]),
    ...(value.note === undefined ? [] : [value.note]),
  ]
}

function joined(parts: readonly string[]): string {
  return parts.join(copy.price.separator)
}
