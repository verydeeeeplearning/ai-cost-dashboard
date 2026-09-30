import type { ResultCostDto, ResultDocumentDto } from '@/application/dtos/result-document'
import type { ExportTable } from '@/application/ports/result-exporter'
import {
  EXPORT_COLUMNS,
  HARDWARE_EXPORT_COLUMNS,
  hardwareExportCells,
} from '@/application/mappers/export-columns'

/**
 * 저장 당시의 표시 금액과 이름만 사용하며, 기준정보를 다시 조회하지 않는다. 하드웨어 대안의 기록이 있는 문서는
 * 브라우저 내보내기와 같이 하드웨어 출처 열을 추가한다.
 */
export function resultTableFromDocument(document: ResultDocumentDto): ExportTable {
  const { hardware } = document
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
  ]
  const labels = document.periods.map((period) => period.label)
  return {
    columns:
      hardware === undefined ? EXPORT_COLUMNS : [...EXPORT_COLUMNS, ...HARDWARE_EXPORT_COLUMNS],
    rows: [
      ...document.selected.periods.flatMap((period) => {
        const label =
          document.periods.find((item) => item.periodId === period.periodId)?.label ??
          period.periodId
        return [
          ...document.workloads.map((workload) => {
            const cost = workload.periods.find((item) => item.periodId === period.periodId)?.cost
            if (cost === undefined) throw new Error('저장 결과 문서에 업무 기간 비용이 없다.')
            return row(workload.name, workload.optionName, label, cost, workload)
          }),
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
