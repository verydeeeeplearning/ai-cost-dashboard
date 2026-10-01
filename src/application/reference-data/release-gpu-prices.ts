import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import {
  asiaCityOf,
  vendorTypeOf,
  type GpuPriceEntry,
  type PriceRegionScope,
} from '@/domain/services/gpu-price-selection'
import { Decimal } from '@/domain/value-objects/decimal'
import { HOURS_PER_MONTH } from '@/domain/value-objects/units'

type RentalCondition = NonNullable<GpuPriceEntry['pricingCondition']>

/** 약정 개월 수별 요금 조건이다. 번들 GPU 가격 목록이 사용하는 조건만 변환한다. */
const CONDITION_OF_MONTHS: Readonly<Record<number, RentalCondition>> = {
  1: 'reserved_1_month',
  12: 'reserved_1_year',
  36: 'reserved_3_year',
}

/** 항목 ID의 요금 조건 부분이다. 번들 GPU 가격 목록과 같은 규칙이다. */
const CONDITION_SLUG: Readonly<Record<RentalCondition, string>> = {
  on_demand: 'on-demand',
  reserved_1_month: 'reserved-1-month',
  reserved_1_year: 'reserved-1-year',
  reserved_3_year: 'reserved-3-year',
}

export interface ReleaseGpuPriceDates {
  /** 적용 기간을 확인하는 날짜(YYYY-MM-DD)다. */
  readonly today: string
  /** 항목의 조회일로 기록하는 릴리스 발행일(YYYY-MM-DD)이다. */
  readonly asOf: string
}

interface Candidate {
  readonly revision: PriceRevision
  readonly condition: RentalCondition
  readonly hourlyPerGpu: Decimal
  readonly gpusPerUnit: Decimal
}

/**
 * 발행 릴리스의 가격 개정을 GPU 가격 목록 항목으로 바꾼다(2D 7-3). GPU 시간 가격 중 USD 목록가, 오늘 적용하는 가격,
 * 시간 단위 과금, 온디맨드 또는 1개월·1년·3년 약정만 사용한다. 약정 선납액은 약정 기간(개월 × 730시간)으로 나눠 시간당
 * 요금에 더하고, 인스턴스 가격은 GPU 수로 나눈다. 같은 공급업체·하드웨어·요금 조건의 가격이 여러 지역에 있으면, GPU당
 * 가격이 가장 낮은 지역 1개를 사용한다. 단, 서울·도쿄·싱가포르 지역의 가격은 아시아 묶음으로 따로 고른다(아시아 가격
 * 2단계). 따라서 공급업체마다 요금 조건과 지역 묶음별로 항목이 1개이며, 중앙값 계산에서 지역 수가 많은 공급업체의 비중이
 * 커지지 않는다. 항목 ID는 번들 목록과 같은 '공급업체-하드웨어-요금 조건' 규칙이고 아시아 묶음은 '-asia'를 붙이므로,
 * 사용자가 선택한 번들 항목 ID를 발행 목록에서도 사용할 수 있다.
 */
export function gpuPriceEntriesOf(
  revisions: readonly PriceRevision[],
  dates: ReleaseGpuPriceDates,
): readonly GpuPriceEntry[] {
  const groups = new Map<string, Candidate[]>()
  for (const revision of revisions) {
    const candidate = candidateOf(revision, dates.today)
    if (candidate === null) continue
    const id = entryIdOf(
      revision.provider,
      revision.modelId!,
      candidate.condition,
      regionGroupOf(revision.region ?? undefined),
    )
    groups.set(id, [...(groups.get(id) ?? []), candidate])
  }
  return [...groups.entries()]
    .map(([id, candidates]) => entryOf(id, candidates, dates.asOf))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
}

export interface ReleaseGpuPriceCatalogIdentity {
  readonly catalogId: string
  readonly releaseId: string
  /** 릴리스의 발행 시각(ISO 8601)이다. */
  readonly publishedAt: string
}

/**
 * 번들 GPU 가격 목록의 공개 가격을 발행 가격으로 교체한 목록이다(2D 7-3). 발행 가격이 있는 공급업체의 지역 묶음(기본,
 * 아시아)은 번들 공개 가격을 모두 발행 가격으로 교체하고, 발행 가격이 없는 공급업체·지역 묶음의 공개 가격과 참고 추정가는
 * 유지한다. 따라서 아시아 지역을 수집하기 전의 발행 가격이 번들 아시아 가격을 제거하지 않는다. 발행 가격이 없으면
 * null이다.
 */
export function mergeReleaseGpuPrices(
  bundled: GpuPriceCatalog,
  released: readonly GpuPriceEntry[],
  identity: ReleaseGpuPriceCatalogIdentity,
): GpuPriceCatalog | null {
  if (released.length === 0) return null
  const groups = [...new Set(released.map(providerGroupOf))].sort()
  const replaced = new Set(groups)
  const kept = bundled.entries.filter(
    (entry) => entry.source !== 'public_list' || !replaced.has(providerGroupOf(entry)),
  )
  const entries = [...kept, ...released].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  )
  const date = identity.publishedAt.slice(0, 10)
  return {
    catalogId: identity.catalogId,
    sourceNote: `${bundled.sourceNote} 발행 릴리스 ${identity.releaseId}(${date})의 공개 GPU 가격 ${released.length}개로 ${groups.join(', ')}의 공개 가격을 교체했다.`,
    entries,
  }
}

function candidateOf(revision: PriceRevision, today: string): Candidate | null {
  const { conditions, market } = revision
  if (
    revision.dimension !== 'gpu_hour' ||
    revision.modelId === null ||
    revision.currency !== 'USD' ||
    (conditions.billingPeriod !== undefined && conditions.billingPeriod !== 'hour') ||
    conditions.utcWindows !== undefined ||
    conditions.contextTokens !== undefined ||
    conditions.minimumSeats !== undefined ||
    conditions.batch !== undefined ||
    (market?.priceKind ?? 'list') !== 'list' ||
    market?.vendorChannel === 'aggregator' ||
    (revision.effectiveFrom !== null && revision.effectiveFrom > today) ||
    (revision.effectiveUntil !== null && revision.effectiveUntil <= today)
  )
    return null
  const months = conditions.commitmentMonths
  const condition = months === undefined ? 'on_demand' : CONDITION_OF_MONTHS[months]
  if (condition === undefined) return null
  if (conditions.upfrontAmount !== undefined && months === undefined) return null
  const gpusPerUnit = Decimal.fromInteger(conditions.gpusPerUnit ?? 1)
  let hourlyPerUnit = Decimal.parse(revision.rate).dividedBy(Decimal.parse(revision.unitQuantity))
  if (conditions.upfrontAmount !== undefined)
    hourlyPerUnit = hourlyPerUnit.plus(
      Decimal.parse(conditions.upfrontAmount).dividedBy(
        Decimal.fromInteger(months!).times(HOURS_PER_MONTH),
      ),
    )
  const hourlyPerGpu = hourlyPerUnit.dividedBy(gpusPerUnit)
  return hourlyPerGpu.isPositive() ? { revision, condition, hourlyPerGpu, gpusPerUnit } : null
}

function entryOf(id: string, candidates: readonly Candidate[], asOf: string): GpuPriceEntry {
  const [chosen] = candidates.toSorted(
    (left, right) =>
      left.hourlyPerGpu.compare(right.hourlyPerGpu) ||
      (left.revision.region ?? '').localeCompare(right.revision.region ?? ''),
  )
  const { revision, condition, hourlyPerGpu, gpusPerUnit } = chosen!
  const prefix = `${revision.channel}:`
  const name = revision.optionId.startsWith(prefix)
    ? revision.optionId.slice(prefix.length)
    : revision.optionId
  const regions = new Set(candidates.map(({ revision: { region } }) => region)).size
  const asia = regionGroupOf(revision.region ?? undefined) === 'asia'
  return {
    id,
    hardwareId: revision.modelId!,
    provider: revision.provider,
    product: revision.region === null ? name : `${name} (${revision.region})`,
    pricingCondition: condition,
    hourlyPerGpu,
    gpusPerUnit,
    source: 'public_list',
    sourceRef: `price-revision:${revision.id}`,
    asOf,
    note: [
      noteOf(revision, gpusPerUnit),
      ...(revision.region === null ? [] : [`지역은 ${revision.region}이다.`]),
      ...(regions > 1
        ? [
            `${asia ? '아시아(서울·도쿄·싱가포르) ' : ''}발행 가격 ${regions}개 지역 중 가장 낮은 가격이다.`,
          ]
        : []),
    ].join(' '),
    vendorType: vendorTypeOf(revision),
    ...(revision.region === null ? {} : { region: revision.region }),
  }
}

function noteOf(revision: PriceRevision, gpusPerUnit: Decimal): string {
  const { upfrontAmount, commitmentMonths } = revision.conditions
  const gpus = `GPU ${gpusPerUnit.toString()}개`
  if (upfrontAmount !== undefined)
    return `예약 기간 선납액 ${upfrontAmount} USD를 ${commitmentMonths}개월 × 730시간으로 나누고, 시간당 요금 ${revision.rate} USD를 더한 뒤, ${gpus}로 나눈 값이다.`
  return gpusPerUnit.equals(Decimal.ONE)
    ? `GPU 1개 시간당 ${revision.rate} USD다.`
    : `인스턴스 시간당 ${revision.rate} USD를 ${gpus}로 나눈 값이다.`
}

/** 가격 지역의 묶음이다. 서울·도쿄·싱가포르 지역은 아시아 묶음이고, 다른 지역과 지역이 없는 가격은 기본 묶음이다. */
function regionGroupOf(region: string | undefined): PriceRegionScope {
  return region !== undefined && asiaCityOf(region) !== undefined ? 'asia' : 'default'
}

/** 번들 공개 가격을 교체하는 단위(공급업체와 지역 묶음)의 이름이다. 목록 설명에도 사용한다. */
function providerGroupOf(entry: Pick<GpuPriceEntry, 'provider' | 'region'>): string {
  return regionGroupOf(entry.region) === 'asia' ? `${entry.provider}(아시아)` : entry.provider
}

function entryIdOf(
  provider: string,
  hardwareId: string,
  condition: RentalCondition,
  group: PriceRegionScope,
): string {
  const slug = provider
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug}-${hardwareId}-${CONDITION_SLUG[condition]}${group === 'asia' ? '-asia' : ''}`
}
