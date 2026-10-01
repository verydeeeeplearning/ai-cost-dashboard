import type {
  AppliedGpuPriceDto,
  CurveConfigDto,
  GpuPriceEntryDto,
  HardwareCurveDto,
  HardwareOperatingDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'
import type { HardwarePlan } from '@/application/hardware/hardware-plans'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import type { SnapshotCurve } from '@/application/reference-data/benchmark-snapshot'
import {
  asiaCityOf,
  referenceFallbackAvailable,
  type GpuPriceEntry,
  type HardwarePriceSelection,
  type PriceRegionScope,
} from '@/domain/services/gpu-price-selection'
import type { HardwareResult, OperatingValue } from '@/domain/services/hardware-comparison'
import { Money } from '@/domain/value-objects/money'

/** 하드웨어 1종의 선택 결과와 비교 결과를 화면 DTO로 바꾼다. 곡선 측정점에는 지표 3개와 실행 링크를 함께 둔다. */
export function toHardwareRowDto(
  plan: HardwarePlan,
  result: HardwareResult,
  display: MoneyDisplay,
  currency: string,
  priceRegion: PriceRegionScope = 'default',
): HardwareRowDto {
  const { hardware, candidate, chosen, selection, entries } = plan
  const entry = entries.find(({ id }) => id === selection?.entryId)
  return {
    hardwareId: hardware.id,
    name: hardware.name,
    vendor: hardware.vendor,
    memoryGb: hardware.memoryGb.toString(),
    rentalUnits: hardware.rentalUnits.map((unit) => unit.toString()),
    gpusPerUnit: candidate.gpusPerUnit.toString(),
    measurement: candidate.measurement.kind,
    ...(candidate.measurement.kind === 'estimate'
      ? {
          estimate: {
            tokensPerGpuPerMonth: candidate.measurement.tokensPerGpuPerMonth.toString(),
            source: plan.estimateSource ?? 'estimated',
          },
        }
      : {}),
    ...(chosen === undefined || result.series === undefined
      ? {}
      : { curve: curveOf(chosen.source, result.series) }),
    curveOptions: plan.options.map(({ source }) => configOf(source)),
    ...(plan.curveSelection === undefined ? {} : { curveSelection: plan.curveSelection }),
    approximated: result.approximated,
    ...(selection === undefined ? {} : { price: appliedPriceOf(selection, entry) }),
    priceEntries: entries.map(priceEntryOf),
    referenceAvailable: referenceFallbackAvailable(entries, hardware.id, priceRegion),
    operating: operatingOf(result.operating, display, currency),
  }
}

function configOf(source: SnapshotCurve): CurveConfigDto {
  const first = source.points[0]
  const last = source.points.at(-1)
  return {
    id: source.id,
    framework: source.key.framework,
    specDecoding: source.key.specDecoding,
    disaggregated: source.key.disaggregated,
    date: source.key.date,
    range: {
      min: first?.interactivity.toString() ?? '',
      max: last?.interactivity.toString() ?? '',
    },
  }
}

function curveOf(
  source: SnapshotCurve,
  series: NonNullable<HardwareResult['series']>,
): HardwareCurveDto {
  return {
    ...configOf(source),
    ...(source.image === undefined ? {} : { image: source.image }),
    ...(source.runUrl === undefined ? {} : { runUrl: source.runUrl }),
    points: source.points.map((point, index) => {
      const metric = series.points[index]
      return {
        interactivity: point.interactivity.toString(),
        throughputPerGpu: point.throughput.toString(),
        ...(metric?.costPerMillion === undefined
          ? {}
          : { costPerMillion: metric.costPerMillion.toString() }),
        ...(metric?.tokensPerDollar === undefined
          ? {}
          : { tokensPerDollar: metric.tokensPerDollar.toString() }),
        concurrency: point.concurrency,
        ...(point.runUrl === undefined ? {} : { runUrl: point.runUrl }),
      }
    }),
    dominatedCount: source.dominatedCount,
    reducedCount: source.reducedCount,
    ...(source.revisionId === undefined ? {} : { revisionId: source.revisionId }),
    evidence: toEvidenceDto(series.evidence),
  }
}

function priceEntryOf(entry: GpuPriceEntry): GpuPriceEntryDto {
  const asiaCity = entry.region === undefined ? undefined : asiaCityOf(entry.region)
  return {
    id: entry.id,
    provider: entry.provider,
    product: entry.product,
    ...(entry.pricingCondition === undefined ? {} : { pricingCondition: entry.pricingCondition }),
    hourlyPerGpu: entry.hourlyPerGpu.toString(),
    gpusPerUnit: entry.gpusPerUnit.toString(),
    source: entry.source,
    sourceRef: entry.sourceRef,
    asOf: entry.asOf,
    ...(entry.note === undefined ? {} : { note: entry.note }),
    ...(entry.region === undefined ? {} : { region: entry.region }),
    ...(asiaCity === undefined ? {} : { asiaCity }),
  }
}

function appliedPriceOf(
  selection: HardwarePriceSelection,
  entry: GpuPriceEntry | undefined,
): AppliedGpuPriceDto {
  return {
    rule: selection.rule,
    source: selection.price.source,
    hourlyPerGpu: selection.price.hourlyPerGpu.toString(),
    ...(entry === undefined ? {} : { entry: priceEntryOf(entry) }),
  }
}

function operatingOf(
  value: OperatingValue,
  display: MoneyDisplay,
  currency: string,
): HardwareOperatingDto {
  if (value.status === 'out_of_range') {
    return {
      status: 'out_of_range',
      range: { min: value.range.min.toString(), max: value.range.max.toString() },
    }
  }
  return {
    status: value.status,
    ...(value.throughputPerGpu === undefined
      ? {}
      : { throughputPerGpu: value.throughputPerGpu.toString() }),
    interpolated: value.interpolated,
    monthlyThroughputPerGpu: value.monthlyThroughputPerGpu.toString(),
    requiredGpus: value.requiredGpus.toString(),
    provisionedGpus: value.provisionedGpus.toString(),
    ...(value.status === 'calculated'
      ? {
          monthlyGpuCost: display.money(Money.of(value.monthlyGpuCost, currency)),
          monthlyTotal: display.money(Money.of(value.monthlyTotal, currency)),
        }
      : {}),
    evidence: value.evidence.map(toEvidenceDto),
  }
}
