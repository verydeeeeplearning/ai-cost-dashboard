import { InvalidInputError } from '@/domain/errors/domain-error'
import { requirePositive } from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import type { PricingCondition } from '@/domain/value-objects/pricing-condition'
import type { HardwarePrice } from './hardware-comparison'

/**
 * GPU 가격 목록의 항목이다. public_list는 공급업체가 공개한 임대 가격이고, reference_estimate는 SemiAnalysis의 비용
 * 추정이다. sourceRef는 공개 가격 페이지 주소 또는 워크북 셀 위치이고, asOf는 조회일 또는 기준 월이다.
 */
export interface GpuPriceEntry {
  readonly id: string
  readonly hardwareId: string
  readonly provider: string
  readonly product: string
  /** 공개 가격의 요금 조건이다. 참고 추정가는 요금 조건이 없다. */
  readonly pricingCondition?: Exclude<PricingCondition, 'purchase'>
  readonly hourlyPerGpu: Decimal
  /** 한 번에 임대하는 GPU 수다. */
  readonly gpusPerUnit: Decimal
  readonly source: 'public_list' | 'reference_estimate'
  readonly sourceRef: string
  readonly asOf: string
  readonly note?: string
  /** 공급업체 구분이다. 생략하면 공급업체 이름으로 판단한다(vendorTypeOf). */
  readonly vendorType?: GpuVendorType
}

/** 대형 클라우드(CSP)와 GPU 전문 클라우드(Neocloud)의 구분이다(E8). */
export type GpuVendorType = 'csp' | 'neocloud'

/** 대형 클라우드로 구분하는 공급업체 이름이다. */
const CSP_PROVIDERS: ReadonlySet<string> = new Set([
  'AWS',
  'Microsoft Azure',
  'Google Cloud',
  'Oracle OCI',
])

/** 가격 항목의 공급업체 구분이다. 항목에 구분이 없으면 공급업체 이름으로 판단한다. */
export function vendorTypeOf(entry: Pick<GpuPriceEntry, 'provider' | 'vendorType'>): GpuVendorType {
  return entry.vendorType ?? (CSP_PROVIDERS.has(entry.provider) ? 'csp' : 'neocloud')
}

export interface HardwarePriceQuery {
  readonly hardwareId: string
  /** 조직 견적(GPU 1개 시간당 가격)이다. 있으면, 다른 가격보다 먼저 사용한다. */
  readonly orgQuote?: { readonly hourlyPerGpu: Decimal }
  /** 사용자가 선택한 공개 가격 항목이다. */
  readonly entryId?: string
  /** 사용자가 참고 추정가 적용을 선택했으면, true다(H4). */
  readonly allowReference: boolean
  /** 중앙값을 계산하는 공급업체 범위다(E8). 생략하면 전체(all)다. */
  readonly medianScope?: MedianScope
}

/** 공개 온디맨드 가격의 중앙값을 계산하는 공급업체 범위다. all은 CSP와 Neocloud를 함께 계산한다. */
export type MedianScope = 'all' | GpuVendorType

export type PriceRule = 'org_quote' | 'chosen_entry' | 'public_median' | 'reference_estimate'

export interface HardwarePriceSelection {
  readonly rule: PriceRule
  /** 가격 목록의 항목에서 가져온 가격이면, 항목 ID다. */
  readonly entryId?: string
  readonly price: HardwarePrice
}

/**
 * 하드웨어의 GPU 가격을 선택한다. 순서는 조직 견적, 사용자가 선택한 공개 가격 항목, 공개 온디맨드 가격의 중앙값 항목,
 * 참고 추정가(사용자가 허용한 경우만)다(D4, H4). 중앙값은 실제 공개 항목 1개를 가리키도록, 항목 수가 짝수이면, 중앙의
 * 항목 2개 중 낮은 쪽을 사용한다. 중앙값 범위(medianScope)를 CSP 또는 Neocloud로 지정하면, 해당 구분의 항목만으로
 * 중앙값을 계산하고, 해당 구분에 항목이 없으면 공개 가격이 없는 경우와 같이 처리한다(E8). 선택할 가격이 없으면, 결과가
 * 없고, 화면은 '가격 입력 필요'로 표시한다.
 */
export function selectHardwarePrice(
  entries: readonly GpuPriceEntry[],
  query: HardwarePriceQuery,
): HardwarePriceSelection | undefined {
  if (query.orgQuote !== undefined) {
    requirePositive(query.orgQuote.hourlyPerGpu, 'orgQuote')
    return Object.freeze({
      rule: 'org_quote',
      price: Object.freeze({ hourlyPerGpu: query.orgQuote.hourlyPerGpu, source: 'org_quote' }),
    })
  }
  if (query.entryId !== undefined) {
    const chosen = entries.find(({ id }) => id === query.entryId)
    if (chosen === undefined || chosen.hardwareId !== query.hardwareId) {
      throw new InvalidInputError(
        'entryId',
        `하드웨어 ${query.hardwareId}의 가격 항목이 아니다: ${query.entryId}`,
      )
    }
    return selectionOf('chosen_entry', chosen)
  }
  const median = publicMedianOf(entries, query.hardwareId, query.medianScope ?? 'all')
  if (median !== undefined) {
    return selectionOf('public_median', median)
  }
  const reference = referenceOf(entries, query.hardwareId)
  return query.allowReference && reference !== undefined
    ? selectionOf('reference_estimate', reference)
    : undefined
}

/**
 * 참고 추정가 허용(allowReference)이 가격을 바꿀 수 있으면, true다. 공개 온디맨드 가격이 있으면, 중앙값을 먼저 사용하므로,
 * 참고 추정가 허용은 가격을 바꾸지 않는다. 따라서 참고 추정가는 가격 항목으로 직접 선택한다.
 */
export function referenceFallbackAvailable(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
): boolean {
  return (
    publicOnDemandOf(entries, hardwareId).length === 0 &&
    referenceOf(entries, hardwareId) !== undefined
  )
}

/**
 * 하드웨어의 공개 온디맨드 가격 중앙값 항목을 전체, CSP, Neocloud 범위별로 계산한다(E8). 범위에 항목이 없으면
 * undefined다. 기본 가격 규칙을 바꾸기 전에 범위별 차이를 비교하는 데 사용한다.
 */
export function publicMediansByVendorType(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
): Readonly<Record<MedianScope, GpuPriceEntry | undefined>> {
  return {
    all: publicMedianOf(entries, hardwareId, 'all'),
    csp: publicMedianOf(entries, hardwareId, 'csp'),
    neocloud: publicMedianOf(entries, hardwareId, 'neocloud'),
  }
}

function publicMedianOf(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
  scope: MedianScope,
): GpuPriceEntry | undefined {
  const onDemand = publicOnDemandOf(entries, hardwareId)
    .filter((entry) => scope === 'all' || vendorTypeOf(entry) === scope)
    .toSorted((left, right) => left.hourlyPerGpu.compare(right.hourlyPerGpu))
  return onDemand[Math.floor((onDemand.length - 1) / 2)]
}

function publicOnDemandOf(entries: readonly GpuPriceEntry[], hardwareId: string): GpuPriceEntry[] {
  return entries.filter(
    (item) =>
      item.hardwareId === hardwareId &&
      item.source === 'public_list' &&
      item.pricingCondition === 'on_demand',
  )
}

function referenceOf(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
): GpuPriceEntry | undefined {
  return entries.find(
    (item) => item.hardwareId === hardwareId && item.source === 'reference_estimate',
  )
}

function selectionOf(rule: PriceRule, entry: GpuPriceEntry): HardwarePriceSelection {
  return Object.freeze({
    rule,
    entryId: entry.id,
    price: Object.freeze({
      hourlyPerGpu: entry.hourlyPerGpu,
      source: entry.source,
      sourceRef: entry.sourceRef,
    }),
  })
}

/**
 * 가격에 맞는 기본 임대 단위다. 가격 목록 항목의 가격이면, 항목의 GPU 수 이상인 가장 작은 임대 단위이고(예를 들어 8개
 * 단위 인스턴스 가격은 8개), 그런 단위가 없으면, 항목의 GPU 수다. 조직 견적처럼 항목이 없으면, 가장 작은 임대 단위다.
 */
export function defaultRentalUnit(rentalUnits: readonly Decimal[], priceUnit?: Decimal): Decimal {
  const units = rentalUnits.toSorted((left, right) => left.compare(right))
  if (priceUnit === undefined) {
    return units[0] ?? Decimal.ONE
  }
  return units.find((unit) => unit.compare(priceUnit) >= 0) ?? priceUnit
}
