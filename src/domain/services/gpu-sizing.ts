import { validateGpuCapacity, type GpuCapacity } from '@/domain/entities/deployment-option'
import { requireNonNegative } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import { Decimal } from '@/domain/value-objects/decimal'
import { createEvidence, evidenceInput, type Evidence } from '@/domain/value-objects/evidence'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

export interface GpuSizingInput {
  readonly monthlyTokens: Decimal
  readonly capacity: GpuCapacity
}

export interface CalculatedGpuSizing {
  readonly status: 'calculated'
  /** 올림 전 GPU 수다. */
  readonly exactGpus: Decimal
  readonly requiredGpus: Decimal
  /** 임대 또는 구매 단위의 개수다. */
  readonly units: Decimal
  /** 단위 크기로 올림한 GPU 수다. 비용은 이 수로 계산한다. */
  readonly provisionedGpus: Decimal
  readonly evidence: Evidence
}

export interface UnknownGpuSizing {
  readonly status: 'unknown'
  readonly reasonCode: string
  readonly missingFields: readonly string[]
  readonly evidence: Evidence
}

export type GpuSizing = CalculatedGpuSizing | UnknownGpuSizing

/**
 * 필요 GPU 수 = 올림(월 토큰 × 여유율 ÷ GPU당 월 처리량)이고, 단위 크기의 배수로 다시 올림한다.
 * 필요 GPU 수는 GPU 수 × 처리량이 월 토큰 × 여유율 이상이 되는 최소 정수이며, 수요가 있으면 1개 이상이다.
 * 처리량 근거가 없으면 GPU 수를 추정하지 않고 미산정으로 반환한다.
 * 다만 월 수요가 0이면 처리량과 관계없이 GPU가 필요하지 않으므로 0개로 산정한다.
 */
export function sizeGpus(input: GpuSizingInput): GpuSizing {
  requireNonNegative(input.monthlyTokens, 'monthlyTokens')
  validateGpuCapacity(input.capacity)
  const { headroomFactor, gpusPerUnit, throughput } = input.capacity
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizing,
    [
      evidenceInput('monthlyTokens', input.monthlyTokens, 'tokens/month'),
      evidenceInput('headroomFactor', headroomFactor, 'factor'),
      evidenceInput(
        'throughputPerGpu',
        throughput?.tokensPerGpuPerMonth ?? null,
        'tokens/GPU-month',
        throughput?.sourceRef,
      ),
      evidenceInput('gpusPerUnit', gpusPerUnit, 'GPUs/unit'),
    ],
    throughput === undefined
      ? []
      : [{ code: ASSUMPTION_CODES.throughputSource, value: throughput.source }],
  )
  if (input.monthlyTokens.isZero()) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence)
  }
  if (throughput === undefined) {
    const sizing: UnknownGpuSizing = {
      status: 'unknown',
      reasonCode: REASON_CODES.missingThroughput,
      missingFields: Object.freeze(['throughputPerGpu']),
      evidence,
    }
    return Object.freeze(sizing)
  }
  const load = input.monthlyTokens.times(headroomFactor)
  const exactGpus = load.dividedBy(throughput.tokensPerGpuPerMonth)
  return calculatedSizing(
    exactGpus,
    requiredGpusFor(load, throughput.tokensPerGpuPerMonth, exactGpus),
    gpusPerUnit,
    evidence,
  )
}

/**
 * 나눗셈 몫은 소수점 이하 12자리에서 반올림하므로, 몫을 올림한 GPU 수의 처리량 합계가 수요보다 작을 수 있다.
 * 이때는 GPU를 1개 더한다. 반올림 오차는 1보다 작으므로 1개를 더하면 수요를 처리할 수 있다.
 */
function requiredGpusFor(load: Decimal, tokensPerGpu: Decimal, exactGpus: Decimal): Decimal {
  const ceiling = exactGpus.ceil()
  return ceiling.times(tokensPerGpu).compare(load) < 0 ? ceiling.plus(Decimal.ONE) : ceiling
}

function calculatedSizing(
  exactGpus: Decimal,
  requiredGpus: Decimal,
  gpusPerUnit: Decimal,
  evidence: Evidence,
): CalculatedGpuSizing {
  const units = requiredGpus.dividedBy(gpusPerUnit).ceil()
  const sizing: CalculatedGpuSizing = {
    status: 'calculated',
    exactGpus,
    requiredGpus,
    units,
    provisionedGpus: units.times(gpusPerUnit),
    evidence,
  }
  return Object.freeze(sizing)
}
