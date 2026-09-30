import type { HardwareOptionInput } from '@/application/dtos/scenario-input'
import type {
  HardwareOptionDto,
  HardwarePriceDto,
  HardwareWorkloadCurveDto,
} from '@/application/dtos/scenario-overview'
import { required } from '@/application/scenario/required'
import {
  curveSourceRefOf,
  hardwareSourceOf,
  type ScenarioModel,
} from '@/application/scenario/scenario-model'
import { workloadCurveOf, type GpuDeploymentOption } from '@/domain/entities/deployment-option'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { SOURCE_CURRENCY_DISPLAY } from './money-display'

/**
 * 하드웨어 대안의 하드웨어, 가격, 측정 출처를 반환한다. 가격은 대안을 추가할 때 입력한 값이므로, 표시 통화와 관계없이
 * 기준정보 통화로 반환한다. 업무별 곡선은 업무 순서를 따르고, 운영점은 계산에 사용한 값(응답 속도 목표가 있으면,
 * 목표)이다.
 */
export function toHardwareOptionDto(
  model: ScenarioModel,
  item: HardwareOptionInput,
  option: GpuDeploymentOption,
): HardwareOptionDto {
  const { snapshot, device } = hardwareSourceOf(item, model.hardware)
  const measured = required(option.capacity.measured, `options.${option.id}.measured`)
  return {
    hardwareId: item.hardwareId,
    vendor: device.vendor,
    modelKey: item.modelKey,
    precision: item.precision,
    gpusPerUnit: item.gpusPerUnit,
    price: priceOf(item, option.currency),
    snapshot: {
      name: snapshot.source.name,
      snapshotId: snapshot.snapshotId,
      contentHash: item.snapshotHash,
      retrievedAt: snapshot.source.retrievedAt,
    },
    workloads: model.workloads.flatMap((workload): HardwareWorkloadCurveDto[] => {
      const selection = item.workloads[workload.id]
      const applied = workloadCurveOf(measured, workload.id)
      if (selection === undefined || applied === undefined) {
        return []
      }
      const curve = required(
        snapshot.curves.find(({ id }) => id === selection.curveId),
        `curves.${selection.curveId}`,
      )
      const { isl, osl, date } = curve.key
      const target = workload.responseTarget?.interactivity
      return [
        {
          workloadId: workload.id,
          curveId: curve.id,
          operatingPoint: (target ?? applied.operatingPoint).toString(),
          operatingPointSource: target === undefined ? 'input' : 'workload_target',
          range: {
            min: required(curve.points[0], `curves.${curve.id}.points`).interactivity.toString(),
            max: required(
              curve.points.at(-1),
              `curves.${curve.id}.points`,
            ).interactivity.toString(),
          },
          measuredLength: {
            isl: required(isl ?? undefined, `curves.${curve.id}.isl`),
            osl: required(osl ?? undefined, `curves.${curve.id}.osl`),
          },
          approximated: applied.approximated,
          measuredAt: date,
          ...(curve.runUrl === undefined ? {} : { runUrl: curve.runUrl }),
          sourceRef: curveSourceRefOf(snapshot, curve),
        },
      ]
    }),
  }
}

function priceOf(item: HardwareOptionInput, currency: string): HardwarePriceDto {
  const { price } = item
  return {
    hourlyPerGpu: SOURCE_CURRENCY_DISPLAY.money(
      Money.of(Decimal.parse(price.hourlyPerGpu), currency),
    ),
    source: price.source,
    pricingCondition: price.pricingCondition,
    ...(price.entryId === undefined ? {} : { entryId: price.entryId }),
    ...(price.sourceRef === undefined ? {} : { sourceRef: price.sourceRef }),
    ...(price.asOf === undefined ? {} : { asOf: price.asOf }),
  }
}
