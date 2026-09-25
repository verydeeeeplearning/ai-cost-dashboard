import type { CalculationRecordDto } from '@/application/dtos/common'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ExportTable, ExportedFile, ResultExporter } from '@/application/ports/result-exporter'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import type { CostValue } from '@/domain/value-objects/cost-value'

export const EXPORT_COLUMNS = Object.freeze([
  '업무',
  '배포 방식',
  '기간',
  '상태',
  '금액',
  '통화',
  '사유',
  '기준정보 버전',
  '계산 실행 ID',
] as const)

const PERIOD_TOTAL_LABEL = '선택 조합 합계'
const CUMULATIVE_TOTAL_LABEL = '선택 조합 누적 합계'

export interface ExportDependencies extends ScenarioDependencies {
  readonly exporter: ResultExporter
}

/**
 * 선택 조합의 업무별·기간별 금액, 기간 합계, 누적 합계를 표로 내보낸다. 미산정과 적용 불가 금액은
 * 0으로 채우지 않고 빈 칸으로 두며 사유를 함께 기록한다. 파일 이름에 계산 실행 ID를 포함한다.
 */
export class ExportResultCsv {
  constructor(private readonly dependencies: ExportDependencies) {}

  execute(input: ScenarioInput): Promise<Result<ExportedFile>> {
    return runUseCase(async () => {
      const { model, record } = await prepareScenario(input, this.dependencies)
      return this.dependencies.exporter.exportTable(
        resultTable(model, record),
        `ai-cost-${record.runId}`,
      )
    })
  }
}

function resultTable(model: ScenarioModel, record: CalculationRecordDto): ExportTable {
  const selected = evaluateMix(model, model.input.selection)
  const row = (subject: string, option: string, period: string, cost: CostValue) => [
    subject,
    option,
    period,
    ...costColumns(cost),
    record.releaseId,
    record.runId,
  ]
  const labelOf = (periodId: string) =>
    required(
      model.periods.find((period) => period.periodId === periodId),
      periodId,
    ).label
  const labels = model.periods.map(({ label }) => label)
  const periodRange = [...new Set([labels[0], labels.at(-1)])].join('~')
  return {
    columns: [...EXPORT_COLUMNS],
    rows: [
      ...selected.result.periods.flatMap((period) => [
        ...period.workloads.map(({ workloadId, optionId, cost }) =>
          row(
            workloadNameOf(model, workloadId),
            optionNameOf(model, optionId),
            labelOf(period.periodId),
            cost,
          ),
        ),
        row(PERIOD_TOTAL_LABEL, '', labelOf(period.periodId), period.total),
      ]),
      row(CUMULATIVE_TOTAL_LABEL, '', periodRange, selected.cumulative),
    ],
  }
}

function workloadNameOf(model: ScenarioModel, workloadId: string): string {
  return required(
    model.workloadEntries.find(({ workload }) => workload.id === workloadId),
    workloadId,
  ).template.name
}

function optionNameOf(model: ScenarioModel, optionId: string): string {
  return required(
    model.options.find(({ id }) => id === optionId),
    optionId,
  ).name
}

/** 상태, 금액, 통화, 사유 열이다. 산정 값이 아니면 금액과 통화를 비운다. */
function costColumns(cost: CostValue): [string, string, string, string] {
  switch (cost.status) {
    case 'calculated':
      return [cost.status, cost.value.amount.toString(), cost.value.currency, '']
    case 'unknown':
      return [
        cost.status,
        '',
        '',
        cost.missingFields.length === 0
          ? cost.reasonCode
          : `${cost.reasonCode}(${cost.missingFields.join(', ')})`,
      ]
    case 'not_applicable':
      return [cost.status, '', '', cost.reasonCode]
  }
}
