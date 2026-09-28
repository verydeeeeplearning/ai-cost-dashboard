import type { GpuPurchase, GpuRental } from '@/domain/value-objects/gpu-acquisition'
import { Decimal } from '@/domain/value-objects/decimal'
import { resolvePrice, type PriceSelection } from './resolve-price'

/** 기존 단가를 대체하고, 선택 실패와 원문 개정을 계산 근거에 보존한다. */
export function resolveGpuAcquisition(
  acquisition: GpuRental | GpuPurchase,
  gpusPerUnit: Decimal,
  selection: PriceSelection,
  commitmentMonths: Decimal,
): GpuRental | GpuPurchase {
  const query = { ...selection.query }
  delete query.commitmentMonths
  const dimension = acquisition.kind === 'purchase' ? 'purchase' : acquisition.billingUnit
  const gpuCount = Number(gpusPerUnit.toString())
  let resolution = resolvePrice(
    {
      ...query,
      dimension,
      ...(Number.isSafeInteger(gpuCount) ? { gpusPerUnit: gpuCount } : {}),
      billingPeriod:
        dimension === 'purchase' ? 'one_time' : dimension === 'gpu_hour' ? 'hour' : 'month',
      ...(commitmentMonths.isPositive()
        ? { commitmentMonths: Number(commitmentMonths.toString()) }
        : {}),
    },
    selection.revisions,
  )
  if (resolution.status === 'resolved') {
    const conditions = resolution.price.conditions
    if (
      conditions.minimumSeats !== undefined ||
      (commitmentMonths.isPositive() && conditions.commitmentMonths === undefined) ||
      (acquisition.kind === 'purchase' && conditions.commitmentMonths !== undefined)
    )
      resolution = Object.freeze({
        status: 'incomplete',
        code: 'PRICE_CONDITION_UNSUPPORTED',
        candidateIds: Object.freeze([resolution.price.id]),
      })
  }
  const price = resolution.status === 'resolved' ? resolution : undefined
  const rate =
    price === undefined
      ? {}
      : price.price.conditions.gpusPerUnit === undefined
        ? { pricePerGpu: price.rateUsd }
        : { pricePerUnit: price.rateUsd }
  const common = {
    ...rate,
    ...(price === undefined ? {} : { sourceRef: price.price.id }),
    priceResolution: resolution,
  }
  return acquisition.kind === 'purchase'
    ? { kind: 'purchase', ...common }
    : {
        kind: 'rental',
        billingUnit: acquisition.billingUnit,
        pricingCondition: acquisition.pricingCondition,
        ...common,
        ...(price?.price.conditions.commitmentMonths === undefined
          ? {}
          : { commitmentMonths: Decimal.fromInteger(price.price.conditions.commitmentMonths) }),
        ...(price?.upfrontUsd === undefined ? {} : { upfrontPerUnit: price.upfrontUsd }),
        ...(acquisition.billedHoursPerMonth === undefined
          ? {}
          : {
              billedHoursPerMonth: acquisition.billedHoursPerMonth,
              ...((acquisition.billedHoursSourceRef ?? acquisition.sourceRef) === undefined
                ? {}
                : {
                    billedHoursSourceRef: acquisition.billedHoursSourceRef ?? acquisition.sourceRef,
                  }),
            }),
      }
}
