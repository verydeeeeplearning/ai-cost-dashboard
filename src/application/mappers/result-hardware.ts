import type {
  DecisionSummaryDto,
  HardwareTippingPointDto,
} from '@/application/dtos/decision-summary'
import type {
  ResultHardwareOptionDto,
  ResultHardwareTippingPointDto,
} from '@/application/dtos/result-document'
import type {
  HardwareOptionDto,
  OptionOverviewDto,
  ScenarioOverviewDto,
} from '@/application/dtos/scenario-overview'
import { costOf, moneyOf, searchResultOf } from './result-document'

/**
 * 보고서와 JSON 결과 문서의 하드웨어 대안 기록이다. 시나리오 개요의 하드웨어 대안(기준정보 대안 뒤의 순서)마다
 * 하드웨어, 가격과 가격 출처, 측정 스냅숏, 업무별 측정 곡선과 요약의 전환 조건을 기록한다. 하드웨어 대안이 없으면, 값이
 * 없다. 선택하지 않은 속성은 결과 문서의 규칙대로 null로 기록한다.
 */
export function toResultHardwareOptions(
  overview: ScenarioOverviewDto,
  summary: DecisionSummaryDto,
): readonly ResultHardwareOptionDto[] | undefined {
  const entries = overview.options.flatMap(({ hardwareOption, ...option }) =>
    hardwareOption === undefined ? [] : [{ option, hardware: hardwareOption }],
  )
  if (entries.length === 0) {
    return undefined
  }
  const nameOf = (optionId: string) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
  return entries.map(({ option, hardware }) =>
    hardwareOptionOf(
      option,
      hardware,
      summary.hardwareTippingPoints?.find(({ optionId }) => optionId === option.optionId),
      nameOf,
    ),
  )
}

function hardwareOptionOf(
  option: Omit<OptionOverviewDto, 'hardwareOption'>,
  hardware: HardwareOptionDto,
  tipping: HardwareTippingPointDto | undefined,
  nameOf: (optionId: string) => string,
): ResultHardwareOptionDto {
  const { price } = hardware
  return {
    optionId: option.optionId,
    name: option.name,
    hardwareId: hardware.hardwareId,
    hardwareName: option.hardware ?? hardware.hardwareId,
    vendor: hardware.vendor,
    hosting: hostingOf(option),
    modelKey: hardware.modelKey,
    modelName: option.model,
    precision: hardware.precision,
    gpusPerUnit: hardware.gpusPerUnit,
    price: {
      hourlyPerGpu: moneyOf(price.hourlyPerGpu),
      source: price.source,
      pricingCondition: price.pricingCondition,
      entryId: price.entryId ?? null,
      sourceRef: price.sourceRef ?? null,
      asOf: price.asOf ?? null,
    },
    snapshot: { ...hardware.snapshot },
    workloads: hardware.workloads.map(({ runUrl, range, measuredLength, ...curve }) => ({
      ...curve,
      range: { ...range },
      measuredLength: { ...measuredLength },
      runUrl: runUrl ?? null,
    })),
    tippingPoint: tipping === undefined ? null : tippingPointOf(tipping, nameOf),
  }
}

/** 하드웨어 대안의 호스팅은 Hyperscaler와 NeoCloud 중 하나다(시나리오 형식 4). */
function hostingOf(
  option: Omit<OptionOverviewDto, 'hardwareOption'>,
): ResultHardwareOptionDto['hosting'] {
  const { hosting } = option
  if (hosting !== 'hyperscaler' && hosting !== 'neocloud') {
    throw new Error(`options.${option.optionId}.hosting`)
  }
  return hosting
}

function tippingPointOf(
  tipping: HardwareTippingPointDto,
  nameOf: (optionId: string) => string,
): ResultHardwareTippingPointDto {
  return {
    apiOptionId: tipping.apiOptionId,
    apiOptionName: nameOf(tipping.apiOptionId),
    periodId: tipping.periodId,
    monthlyTokens: tipping.monthlyTokens,
    measured: tipping.measured === undefined ? null : { ...tipping.measured },
    selfHostCost: costOf(tipping.selfHostCost),
    apiCost: costOf(tipping.apiCost),
    operatingCostPerMonth: costOf(tipping.operatingCostPerMonth),
    status: tipping.status,
    result: searchResultOf(tipping.result),
  }
}
