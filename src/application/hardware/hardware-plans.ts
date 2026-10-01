import type {
  HardwareComparisonSettings,
  HardwareSettings,
} from '@/application/dtos/hardware-comparison-view'
import { priceRegionOf, reject } from '@/application/hardware/comparison-input'
import type {
  BenchmarkSnapshot,
  SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import { chooseCurveAt } from '@/domain/platform/benchmarks/curve-choice'
import type { ScenarioLengthMatch } from '@/domain/platform/benchmarks/length-match'
import {
  defaultRentalUnit,
  selectHardwarePrice,
  type GpuPriceEntry,
  type HardwarePriceSelection,
  type PriceRegionScope,
} from '@/domain/services/gpu-price-selection'
import type { HardwareCandidate } from '@/domain/services/hardware-comparison'
import { Decimal } from '@/domain/value-objects/decimal'
import type { GpuHardware } from '@/domain/value-objects/gpu-hardware'
import {
  createThroughputCurve,
  type ThroughputCurve,
} from '@/domain/value-objects/throughput-curve'

/**
 * 워크북 A100 대안의 하드웨어다. 공개 벤치마크에 A100 측정이 없으므로, 기준정보·시나리오의 추정 월 처리량으로 비교하고,
 * 그래프에는 곡선을 표시하지 않는다.
 */
const ESTIMATE_HARDWARE: GpuHardware = Object.freeze({
  id: 'a100',
  vendor: 'nvidia',
  name: 'A100',
  memoryGb: Decimal.fromInteger(80),
  rentalUnits: Object.freeze([Decimal.ONE, Decimal.fromInteger(8)]),
})

interface CurveOption {
  readonly id: string
  readonly date: string
  readonly curve: ThroughputCurve
  readonly source: SnapshotCurve
}

/** 하드웨어 1종의 비교 입력과 화면 표시에 필요한 선택 결과다. */
export interface HardwarePlan {
  readonly hardware: GpuHardware
  readonly candidate: HardwareCandidate
  readonly options: readonly CurveOption[]
  readonly chosen?: CurveOption
  readonly curveSelection?: 'best_at_operating_point' | 'input'
  readonly entries: readonly GpuPriceEntry[]
  readonly selection?: HardwarePriceSelection
  readonly estimateSource?: string
}

interface PlanInputs {
  readonly snapshot: BenchmarkSnapshot
  readonly curves: readonly SnapshotCurve[]
  readonly catalog: GpuPriceCatalog
  readonly match: ScenarioLengthMatch
  readonly operatingPoint: Decimal
  readonly settings: HardwareComparisonSettings
  readonly estimate: ScenarioModel['throughput']
}

/**
 * 비교할 하드웨어별로 곡선, 가격, 임대 단위를 선택한다. 측정 하드웨어는 스냅숏 순서이고, 추정 처리량의 A100을 마지막에
 * 둔다. 조작 값의 하드웨어, 곡선, 가격 항목, 임대 단위가 비교 대상에 없으면, INVALID_SCENARIO 오류로 거부한다.
 */
export function hardwarePlans(inputs: PlanInputs): HardwarePlan[] {
  const { snapshot, curves, catalog, match, operatingPoint, settings, estimate } = inputs
  const measured = snapshot.hardware.filter(({ id }) =>
    curves.some(({ key }) => key.hardwareId === id),
  )
  const known = new Set([...measured.map(({ id }) => id), ESTIMATE_HARDWARE.id])
  for (const hardwareId of Object.keys(settings.hardware ?? {})) {
    if (!known.has(hardwareId)) {
      reject(`hardware.${hardwareId}`, 'UNKNOWN_HARDWARE', '비교 대상 하드웨어가 아니다')
    }
  }
  const settingOf = (hardwareId: string): HardwareSettings =>
    (Object.hasOwn(settings.hardware ?? {}, hardwareId)
      ? settings.hardware?.[hardwareId]
      : undefined) ?? {}
  const regionScope = priceRegionOf(settings) ?? 'default'
  const pricingOf = (hardware: GpuHardware) => {
    const setting = settingOf(hardware.id)
    const entries = catalog.entries.filter(({ hardwareId }) => hardwareId === hardware.id)
    const selection = priceSelectionOf(hardware.id, setting, entries, regionScope)
    const gpusPerUnit = rentalUnitOf(hardware, setting, selection, entries)
    return { setting, entries, selection, gpusPerUnit }
  }
  const measuredPlans = measured.map((hardware): HardwarePlan => {
    const { setting, entries, selection, gpusPerUnit } = pricingOf(hardware)
    const options = curves
      .filter(({ key }) => key.hardwareId === hardware.id)
      .map((source) => ({
        id: source.id,
        date: source.key.date,
        curve: createThroughputCurve(
          source.points.map(({ interactivity, throughput }) => ({ interactivity, throughput })),
        ),
        source,
      }))
    const chosen =
      setting.curveId === undefined
        ? chooseCurveAt(options, operatingPoint)
        : options.find(({ id }) => id === setting.curveId)
    if (chosen === undefined) {
      return reject(
        `hardware.${hardware.id}.curveId`,
        'UNKNOWN_CURVE',
        '하드웨어의 같은 조건 곡선이 아니다',
      )
    }
    return {
      hardware,
      candidate: {
        hardwareId: hardware.id,
        gpusPerUnit,
        ...(selection === undefined ? {} : { price: selection.price }),
        measurement: { kind: 'curve', curve: chosen.curve, approximated: match.approximated },
      },
      options,
      chosen,
      curveSelection: setting.curveId === undefined ? 'best_at_operating_point' : 'input',
      entries,
      ...(selection === undefined ? {} : { selection }),
    }
  })
  const { entries, selection, gpusPerUnit } = pricingOf(ESTIMATE_HARDWARE)
  const estimatePlan: HardwarePlan = {
    hardware: ESTIMATE_HARDWARE,
    candidate: {
      hardwareId: ESTIMATE_HARDWARE.id,
      gpusPerUnit,
      ...(selection === undefined ? {} : { price: selection.price }),
      measurement: { kind: 'estimate', tokensPerGpuPerMonth: estimate.tokensPerGpuPerMonth },
    },
    options: [],
    entries,
    ...(selection === undefined ? {} : { selection }),
    estimateSource: estimate.source,
  }
  return [...measuredPlans, estimatePlan]
}

function priceSelectionOf(
  hardwareId: string,
  setting: HardwareSettings,
  entries: readonly GpuPriceEntry[],
  regionScope: PriceRegionScope,
): HardwarePriceSelection | undefined {
  if (setting.entryId !== undefined && !entries.some(({ id }) => id === setting.entryId)) {
    reject(
      `hardware.${hardwareId}.entryId`,
      'UNKNOWN_PRICE_ENTRY',
      '하드웨어의 가격 목록 항목이 아니다',
    )
  }
  return selectHardwarePrice(entries, {
    hardwareId,
    ...(setting.orgQuote === undefined
      ? {}
      : { orgQuote: { hourlyPerGpu: Decimal.parse(setting.orgQuote) } }),
    ...(setting.entryId === undefined ? {} : { entryId: setting.entryId }),
    allowReference: setting.useReference === true,
    regionScope,
  })
}

/**
 * 임대 단위다. 사용자가 선택한 단위는 하드웨어의 임대 단위 중 하나여야 하고, 선택하지 않으면, 가격에 맞는 기본 단위다.
 */
function rentalUnitOf(
  hardware: GpuHardware,
  setting: HardwareSettings,
  selection: HardwarePriceSelection | undefined,
  entries: readonly GpuPriceEntry[],
): Decimal {
  if (setting.gpusPerUnit === undefined) {
    const entry = entries.find(({ id }) => id === selection?.entryId)
    return defaultRentalUnit(hardware.rentalUnits, entry?.gpusPerUnit)
  }
  const unit = Decimal.parse(setting.gpusPerUnit)
  if (!hardware.rentalUnits.some((item) => item.compare(unit) === 0)) {
    reject(
      `hardware.${hardware.id}.gpusPerUnit`,
      'UNSUPPORTED_RENTAL_UNIT',
      '하드웨어의 임대 단위가 아니다',
    )
  }
  return unit
}
