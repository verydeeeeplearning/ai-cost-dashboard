import type {
  ResultCostDto,
  ResultDocumentDto,
  ResultDecisionEvidenceDto,
} from '@/application/dtos/result-document'
import type { ExportTable } from '@/application/ports/result-exporter'
import {
  EXPORT_COLUMNS,
  FX_EXPORT_COLUMNS,
  fxExportCells,
  HARDWARE_EXPORT_COLUMNS,
  hardwareExportCells,
  type FxExportSource,
} from '@/application/mappers/export-columns'

/** 저장 문서에 기록한 선택 환율 개정이다. 선택하지 않았으면 undefined다. */
function fxSourceOf(document: ResultDocumentDto): FxExportSource | undefined {
  const rate = document.currency.exchangeRate
  const selected = rate?.selected
  if (rate === null || selected === undefined) return undefined
  return {
    value: rate.value,
    asOf: selected.asOf,
    provider: selected.provider,
    revisionId: selected.revisionId,
  }
}

/**
 * 저장 당시의 표시 금액과 이름만 사용하며, 기준정보를 다시 조회하지 않는다. 하드웨어 대안의 기록이 있는 문서는
 * 브라우저 내보내기와 같이 하드웨어 출처 열을 추가하고, 선택한 환율 개정이 있으면 환율 열을 추가한다.
 */
export function resultTableFromDocument(document: ResultDocumentDto): ExportTable {
  const { hardware } = document
  const fx = fxSourceOf(document)
  const fxCells = fx === undefined ? [] : fxExportCells(fx)
  const decision = document.version === 2 ? document.decisionEvidence : undefined
  const policy = decision?.adoptedImprovements != null
  const names = [...document.selected.options, ...document.baseline.options]
  const hardwareCells = (workload?: { readonly workloadId: string; readonly optionId: string }) =>
    hardware === undefined
      ? []
      : hardwareExportCells(
          hardware.find(({ optionId }) => optionId === workload?.optionId),
          workload?.workloadId ?? '',
        )
  const row = (
    name: string,
    option: string,
    label: string,
    cost: ResultCostDto,
    workload?: { readonly workloadId: string; readonly optionId: string },
    branch?: ResultDecisionEvidenceDto['processingBranches'][number],
  ) => [
    name,
    option,
    label,
    cost.status,
    cost.status === 'calculated' ? (cost.amount ?? '') : '',
    cost.status === 'calculated' ? (cost.currency ?? '') : '',
    cost.status === 'unknown' && cost.missingFields.length > 0
      ? `${cost.reasonCode}(${cost.missingFields.join(', ')})`
      : (cost.reasonCode ?? ''),
    document.record.releaseId,
    document.record.runId,
    ...hardwareCells(workload),
    ...fxCells,
    ...(policy
      ? [
          branch?.workloadId ?? '',
          branch?.modelId ?? '',
          branch?.requestShare ?? '',
          branch?.monthlyRequests ?? '',
          branch?.monthlyInputTokens ?? '',
          branch?.monthlyOutputTokens ?? '',
          JSON.stringify(decision.adoptedImprovements),
          branch === undefined
            ? ''
            : decision.priceApplications
                .filter(
                  (item) =>
                    item.selection === 'selected' &&
                    item.periodId === branch.periodId &&
                    item.workloadId === branch.workloadId &&
                    item.optionId === branch.optionId,
                )
                .flatMap((item) => [
                  ...item.resolvedPrices.map((price) => price.id),
                  ...(item.staticPriceReferences === null
                    ? []
                    : [
                        item.staticPriceReferences.inputPriceRevisionId,
                        item.staticPriceReferences.outputPriceRevisionId,
                      ]),
                ])
                .join(' | '),
        ]
      : []),
  ]
  const labels = document.periods.map((period) => period.label)
  return {
    columns: [
      ...EXPORT_COLUMNS,
      ...(hardware === undefined ? [] : HARDWARE_EXPORT_COLUMNS),
      ...(fx === undefined ? [] : FX_EXPORT_COLUMNS),
      ...(policy
        ? [
            '처리 분기',
            '모델 ID',
            '요청 비중',
            '월 요청 수',
            '월 입력 토큰',
            '월 출력 토큰',
            '채택 규칙',
            '가격 근거',
          ]
        : []),
    ],
    rows: [
      ...document.selected.periods.flatMap((period) => {
        const label =
          document.periods.find((item) => item.periodId === period.periodId)?.label ??
          period.periodId
        return [
          ...(policy
            ? decision.processingBranches
                .filter(
                  (branch) =>
                    branch.selection === 'selected' && branch.periodId === period.periodId,
                )
                .map((branch) => {
                  const origin = branch.originalWorkloadId ?? branch.workloadId
                  const workload = document.workloads.find((item) => item.workloadId === origin)
                  const cost: ResultCostDto = branch.cost ?? {
                    status: 'unknown',
                    amount: null,
                    currency: null,
                    original: null,
                    reasonCode: 'BRANCH_COST_NOT_PRESERVED',
                    missingFields: ['processingBranches.cost'],
                    knownPartial: null,
                  }
                  return row(
                    workload?.name ?? origin,
                    names.find((item) => item.optionId === branch.optionId)?.name ??
                      branch.optionId,
                    label,
                    cost,
                    { workloadId: origin, optionId: branch.optionId },
                    branch,
                  )
                })
            : document.workloads.map((workload) => {
                const cost = workload.periods.find(
                  (item) => item.periodId === period.periodId,
                )?.cost
                if (cost === undefined) throw new Error('저장 결과 문서에 업무 기간 비용이 없다.')
                return row(workload.name, workload.optionName, label, cost, workload)
              })),
          row('선택 조합 합계', '', label, period.total),
        ]
      }),
      row(
        '선택 조합 누적 합계',
        '',
        [...new Set([labels[0], labels.at(-1)])].join('~'),
        document.selected.cumulative,
      ),
    ],
  }
}
