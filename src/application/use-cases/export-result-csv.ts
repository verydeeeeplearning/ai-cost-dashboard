import type { CalculationRecordDto, CostValueDto } from '@/application/dtos/common'
import { scenarioSchemaVersionOf, type ScenarioInput } from '@/application/dtos/scenario-input'
import { toResultDocument } from '@/application/mappers/result-document'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { reportOf } from './build-report'
import type { Result } from '@/application/errors'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import type { ExportTable, ExportedFile, ResultExporter } from '@/application/ports/result-exporter'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import { toHardwareOptionDto } from '@/application/mappers/hardware-option-dto'
import type { GpuDeploymentOption } from '@/domain/entities/deployment-option'
import type { CostValue } from '@/domain/value-objects/cost-value'
import {
  EXPORT_COLUMNS,
  FX_EXPORT_COLUMNS,
  fxExportCells,
  HARDWARE_EXPORT_COLUMNS,
  hardwareExportCells,
  type FxExportSource,
  type HardwareExportSource,
} from '@/application/mappers/export-columns'
import { Decimal } from '@/domain/value-objects/decimal'
export { EXPORT_COLUMNS, HARDWARE_EXPORT_COLUMNS } from '@/application/mappers/export-columns'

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
      const prepared = await prepareScenario(input, this.dependencies)
      const { model, record, display } = prepared
      return this.dependencies.exporter.exportTable(
        scenarioSchemaVersionOf(input) === 6
          ? resultTableFromDocument(toResultDocument(reportOf(prepared), input))
          : resultTable(model, record, display),
        `ai-cost-${record.runId}`,
      )
    })
  }
}

/** 금액은 화면과 같은 표시 통화로 내보낸다. 파일의 계산 실행 ID가 화면과 같기 때문이다. */
function resultTable(
  model: ScenarioModel,
  record: CalculationRecordDto,
  display: MoneyDisplay,
): ExportTable {
  const selected = evaluateMix(model, model.input.selection, 'selected')
  const hardware = hardwareSourcesOf(model)
  const fx = fxSourceOf(model.input)
  const fxCells = fx === undefined ? [] : fxExportCells(fx)
  const row = (
    subject: string,
    option: string,
    period: string,
    cost: CostValue,
    workload?: { readonly workloadId: string; readonly optionId: string },
  ) => [
    subject,
    option,
    period,
    ...costColumns(display.cost(cost)),
    record.releaseId,
    record.runId,
    ...(hardware === undefined
      ? []
      : hardwareExportCells(
          workload === undefined ? undefined : hardware.get(workload.optionId),
          workload?.workloadId ?? '',
        )),
    ...fxCells,
  ]
  const labelOf = (periodId: string) =>
    required(
      model.periods.find((period) => period.periodId === periodId),
      periodId,
    ).label
  const labels = model.periods.map(({ label }) => label)
  const periodRange = [...new Set([labels[0], labels.at(-1)])].join('~')
  return {
    columns: [
      ...EXPORT_COLUMNS,
      ...(hardware === undefined ? [] : HARDWARE_EXPORT_COLUMNS),
      ...(fx === undefined ? [] : FX_EXPORT_COLUMNS),
    ],
    rows: [
      ...selected.result.periods.flatMap((period) => [
        ...period.workloads.map(({ workloadId, optionId, cost }) =>
          row(
            workloadNameOf(
              model,
              (Object.hasOwn(selected.application?.origins ?? {}, workloadId)
                ? selected.application?.origins[workloadId]
                : undefined) ?? workloadId,
            ),
            optionNameOf(model, optionId),
            labelOf(period.periodId),
            cost,
            { workloadId, optionId },
          ),
        ),
        row(PERIOD_TOTAL_LABEL, '', labelOf(period.periodId), period.total),
      ]),
      row(CUMULATIVE_TOTAL_LABEL, '', periodRange, selected.cumulative),
    ],
  }
}

/**
 * 형식 5에서 선택한 환율 개정이다. 표시 통화 환산(currencyConversionFor)과 같이 입력에 고정한 값을 10진 표기로 바꿔
 * 기록하므로, 저장 결과 문서의 적용 환율과 같다. 선택하지 않았으면 undefined다.
 */
function fxSourceOf(input: ScenarioInput): FxExportSource | undefined {
  const selection = input.references?.exchangeRate
  const revisionId = input.references?.exchangeRateRevisionId ?? null
  if (selection === undefined || revisionId === null) return undefined
  return {
    value: Decimal.parse(selection.rate).toString(),
    asOf: selection.asOf,
    provider: selection.provider,
    revisionId,
  }
}

/** 하드웨어 대안 ID별 출처 기록이다. 하드웨어 대안이 없으면, 값이 없고, 출처 열도 추가하지 않는다. */
function hardwareSourcesOf(
  model: ScenarioModel,
): ReadonlyMap<string, HardwareExportSource> | undefined {
  const items = model.input.hardwareOptions ?? []
  if (items.length === 0) {
    return undefined
  }
  return new Map(
    items.map((item) => {
      const option = required(
        model.options.find(
          (candidate): candidate is GpuDeploymentOption =>
            candidate.kind === 'gpu' && candidate.id === item.optionId,
        ),
        `options.${item.optionId}`,
      )
      return [item.optionId, toHardwareOptionDto(model, item, option)]
    }),
  )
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
function costColumns(cost: CostValueDto): [string, string, string, string] {
  switch (cost.status) {
    case 'calculated':
      return [cost.status, cost.value.amount, cost.value.currency, '']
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
