import type { HardwareTippingPointDto } from '@/application/dtos/decision-summary'
import type {
  ResultHardwareOptionDto,
  ResultHardwareTippingPointDto,
} from '@/application/dtos/result-document'
import { COPY, HOSTING_LABELS, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import { formatMoneyFull, formatSpeed, groupDigits } from './format'
import { gpuPriceSourceText } from './gpu-price-source'
import type { ReportItem } from './report-view'
import { storedCostOf, storedMoneyOf } from './stored-report-view'
import { hardwareTippingText, type HardwareTippingText } from './tipping-text'

/** 보고서에 표시하는 하드웨어 대안 1개의 측정 자료, 출처, 전환 조건이다. */
export interface HardwareReportEntry {
  readonly optionId: string
  readonly title: string
  readonly items: readonly ReportItem[]
  /** 요약 카드와 같은 전환 조건 문장이다. 전환 조건을 계산하지 못했으면, 없다. */
  readonly tipping?: HardwareTippingText
}

export interface HardwareReportLabels {
  readonly workloadName: (workloadId: string) => string
  readonly periodLabel: (periodId: string) => string
}

/**
 * 결과 문서 형식의 하드웨어 대안 기록으로 보고서 항목을 만든다. 인쇄용 보고서(보고서 읽기 모델)와 저장 보고서·공개
 * 링크(저장 문서)가 같은 기록을 사용하므로, 화면 3개의 표시 규칙이 같다. 스냅숏 해시는 저장 보고서의 결과 해시와 같이
 * 앞 12자리만 표시하고, 전체 해시는 JSON과 CSV에 기록한다.
 */
export function hardwareReportEntries(
  entries: readonly ResultHardwareOptionDto[],
  labels: HardwareReportLabels,
): readonly HardwareReportEntry[] {
  return entries.map((entry) => ({
    optionId: entry.optionId,
    title: COPY.reportPage.hardware.title(entry.name),
    items: itemsOf(entry, labels.workloadName),
    ...(entry.tippingPoint === null
      ? {}
      : { tipping: tippingOf(entry, entry.tippingPoint, labels.periodLabel) }),
  }))
}

function itemsOf(
  entry: ResultHardwareOptionDto,
  workloadName: (workloadId: string) => string,
): ReportItem[] {
  const copy = COPY.readiness
  const report = COPY.reportPage.hardware
  const { price, snapshot } = entry
  const joined = (parts: readonly (string | null | undefined)[]) =>
    parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' · ')
  return [
    {
      label: copy.hardware,
      value: joined([
        entry.hardwareName,
        HOSTING_LABELS[entry.hosting] ?? entry.hosting,
        copy.rentalUnit(groupDigits(entry.gpusPerUnit)),
      ]),
    },
    {
      label: report.model,
      value: copy.hardwareDetail(entry.modelName, entry.precision.toUpperCase()),
    },
    {
      label: copy.gpuPrice,
      value: joined([
        copy.gpuPriceValue(formatMoneyFull(storedMoneyOf(price.hourlyPerGpu))),
        PRICING_CONDITION_LABELS[price.pricingCondition] ?? price.pricingCondition,
      ]),
    },
    {
      label: report.priceSource,
      value: joined([
        gpuPriceSourceText({
          source: price.source,
          ...(price.asOf === null ? {} : { asOf: price.asOf }),
        }),
        price.sourceRef,
      ]),
      wide: true,
    },
    {
      label: copy.measurement,
      value: joined([
        snapshot.name,
        copy.snapshotDetail(snapshot.snapshotId, snapshot.retrievedAt),
        report.hash(snapshot.contentHash.slice(0, 12)),
      ]),
      wide: true,
    },
    ...entry.workloads.map((curve) => ({
      label: copy.workloadCurve(workloadName(curve.workloadId)),
      value: joined([
        copy.operatingPoint(
          formatSpeed(curve.operatingPoint),
          copy.operatingPointSources[curve.operatingPointSource],
        ),
        copy.measuredRange(formatSpeed(curve.range.min), formatSpeed(curve.range.max)),
        curve.approximated
          ? copy.approximated(
              groupDigits(String(curve.measuredLength.isl)),
              groupDigits(String(curve.measuredLength.osl)),
            )
          : null,
        curve.sourceRef,
      ]),
      wide: true,
    })),
  ]
}

/** 저장 문서의 전환 조건을 요약 화면의 전환 조건으로 변환해, 요약 카드와 같은 문장 규칙을 적용한다. */
function tippingOf(
  entry: ResultHardwareOptionDto,
  tipping: ResultHardwareTippingPointDto,
  periodLabel: (periodId: string) => string,
): HardwareTippingText {
  const item: HardwareTippingPointDto = {
    optionId: entry.optionId,
    apiOptionId: tipping.apiOptionId,
    periodId: tipping.periodId,
    monthlyTokens: tipping.monthlyTokens,
    ...(tipping.measured === null ? {} : { measured: tipping.measured }),
    selfHostCost: storedCostOf(tipping.selfHostCost),
    apiCost: storedCostOf(tipping.apiCost),
    operatingCostPerMonth: storedCostOf(tipping.operatingCostPerMonth),
    status: tipping.status,
    result: searchResultOf(tipping.result),
  }
  const names: Readonly<Record<string, string>> = {
    [entry.optionId]: entry.name,
    [tipping.apiOptionId]: tipping.apiOptionName,
  }
  return hardwareTippingText(item, (optionId) => names[optionId] ?? optionId, periodLabel)
}

/** 금액이 빠진 탐색 결과는 결과를 확인할 수 없으므로, 미산정으로 표시한다. */
function searchResultOf(
  result: ResultHardwareTippingPointDto['result'],
): HardwareTippingPointDto['result'] {
  const { tokensPerGpuPerMonth, selfHostCost, apiCost } = result
  if (result.status === 'found') {
    return tokensPerGpuPerMonth === null || selfHostCost === null || apiCost === null
      ? { status: 'unknown', reasonCode: 'MISSING_RESULT', missingFields: [] }
      : {
          status: 'found',
          tokensPerGpuPerMonth,
          selfHostCost: storedMoneyOf(selfHostCost),
          apiCost: storedMoneyOf(apiCost),
        }
  }
  return result.status === 'unknown'
    ? {
        status: 'unknown',
        reasonCode: result.reasonCode ?? 'MISSING_RESULT',
        missingFields: result.missingFields,
      }
    : { status: 'not_found', reasonCode: result.reasonCode ?? 'MISSING_RESULT' }
}
