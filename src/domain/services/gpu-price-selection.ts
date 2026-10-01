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
  /**
   * 가격의 클라우드 지역 코드다(예를 들어 ap-northeast-2, koreacentral). 모든 지역의 가격이 같으면 global이고, 공급업체가
   * 지역을 공개하지 않으면 없다.
   */
  readonly region?: string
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

/** 모든 지역에 같은 가격을 적용하는 항목의 지역 값이다(예를 들어 OCI 공개 가격). */
export const GLOBAL_PRICE_REGION = 'global'

/** 아시아 가격 기준의 도시다. 2026-10-01 사용자 승인 범위는 서울, 도쿄, 싱가포르다. */
export type AsiaCity = 'seoul' | 'tokyo' | 'singapore'

/** 아시아 가격 기준 도시의 클라우드 지역 코드다(AWS, Azure, Google Cloud, OCI 순서). */
const ASIA_PRICE_REGIONS: Readonly<Record<string, AsiaCity>> = Object.freeze({
  'ap-northeast-2': 'seoul',
  koreacentral: 'seoul',
  'asia-northeast3': 'seoul',
  'ap-seoul-1': 'seoul',
  'ap-northeast-1': 'tokyo',
  japaneast: 'tokyo',
  'asia-northeast1': 'tokyo',
  'ap-tokyo-1': 'tokyo',
  'ap-southeast-1': 'singapore',
  southeastasia: 'singapore',
  'asia-southeast1': 'singapore',
  'ap-singapore-1': 'singapore',
})

/** 클라우드 지역 코드의 아시아 가격 기준 도시다. 서울, 도쿄, 싱가포르 지역이 아니면 undefined다. */
export function asiaCityOf(region: string): AsiaCity | undefined {
  return Object.hasOwn(ASIA_PRICE_REGIONS, region) ? ASIA_PRICE_REGIONS[region] : undefined
}

/**
 * 공개 온디맨드 가격의 중앙값을 계산하는 지역 범위다. default는 아시아 지역 가격을 제외한 기존 가격 목록이고(대부분
 * 미국 지역), asia는 서울·도쿄·싱가포르 지역 가격과 모든 지역 공통 가격이다.
 */
export type PriceRegionScope = 'default' | 'asia'

/**
 * 가격 항목이 지역 범위에 포함되면, true다. 아시아 범위는 지역을 확인한 가격만 포함하므로, 지역이 없는 항목을 제외한다.
 * 기본 범위는 아시아 지역 항목만 제외하므로, 아시아 지역 가격을 추가해도 기존 중앙값이 바뀌지 않는다.
 */
export function inPriceRegionScope(
  entry: Pick<GpuPriceEntry, 'region'>,
  scope: PriceRegionScope,
): boolean {
  const asia = entry.region !== undefined && asiaCityOf(entry.region) !== undefined
  if (scope === 'default') return !asia
  return asia || entry.region === GLOBAL_PRICE_REGION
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
  /** 중앙값을 계산하는 지역 범위다. 생략하면 기본(default)이다. */
  readonly regionScope?: PriceRegionScope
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
 * 중앙값을 계산하고, 해당 구분에 항목이 없으면 공개 가격이 없는 경우와 같이 처리한다(E8). 지역 범위(regionScope)도 같은 방식으로
 * 적용하며, 아시아 범위에 항목이 없으면 다른 지역 가격으로 대체하지 않는다. 선택할 가격이 없으면, 결과가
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
  const median = publicMedianOf(entries, query.hardwareId, {
    vendor: query.medianScope ?? 'all',
    region: query.regionScope ?? 'default',
  })
  if (median !== undefined) {
    return selectionOf('public_median', median)
  }
  const reference = referenceOf(entries, query.hardwareId)
  return query.allowReference && reference !== undefined
    ? selectionOf('reference_estimate', reference)
    : undefined
}

/**
 * 참고 추정가 허용(allowReference)이 가격을 바꿀 수 있으면, true다. 지역 범위에 공개 온디맨드 가격이 있으면, 중앙값을
 * 먼저 사용하므로, 참고 추정가 허용은 가격을 바꾸지 않는다. 따라서 참고 추정가는 가격 항목으로 직접 선택한다.
 */
export function referenceFallbackAvailable(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
  regionScope: PriceRegionScope = 'default',
): boolean {
  return (
    !publicOnDemandOf(entries, hardwareId).some((item) => inPriceRegionScope(item, regionScope)) &&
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
    all: publicMedianOf(entries, hardwareId, { vendor: 'all', region: 'default' }),
    csp: publicMedianOf(entries, hardwareId, { vendor: 'csp', region: 'default' }),
    neocloud: publicMedianOf(entries, hardwareId, { vendor: 'neocloud', region: 'default' }),
  }
}

/** 중앙값을 계산하는 공급업체 구분 범위와 지역 범위다. */
interface MedianScopes {
  readonly vendor: MedianScope
  readonly region: PriceRegionScope
}

function inMedianScopes(entry: GpuPriceEntry, scopes: MedianScopes): boolean {
  return (
    (scopes.vendor === 'all' || vendorTypeOf(entry) === scopes.vendor) &&
    inPriceRegionScope(entry, scopes.region)
  )
}

function publicMedianOf(
  entries: readonly GpuPriceEntry[],
  hardwareId: string,
  scopes: MedianScopes,
): GpuPriceEntry | undefined {
  const onDemand = publicOnDemandOf(entries, hardwareId)
    .filter((entry) => inMedianScopes(entry, scopes))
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
