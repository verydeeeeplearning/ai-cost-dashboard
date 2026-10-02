import type {
  AppliedGpuPriceDto,
  HardwareComparisonViewDto,
} from '@/application/dtos/hardware-comparison-view'
import {
  RENTAL_PRICING_CONDITIONS,
  scenarioSchemaVersionOf,
  type HardwareOptionHosting,
  type HardwareOptionInput,
  type HardwarePriceInput,
  type HardwareWorkloadCurveInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { normalizeDecimal } from '@/application/scenario/prepare-scenario'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import { reject } from './comparison-input'

// 비교 화면의 하드웨어 1종을 시나리오의 하드웨어 대안(형식 4)으로 바꾸는 규칙이다.

/** Hyperscaler로 분류하는 GPU 가격 공급업체다. 나머지 공급업체와 조직 견적은 NeoCloud로 분류한다. */
export const HYPERSCALER_PROVIDERS: readonly string[] = Object.freeze([
  'AWS',
  'Google Cloud',
  'Microsoft Azure',
  'Oracle OCI',
])

/** 하드웨어 대안 ID의 접두사다. 예를 들어 B200 대안은 hw-b200이다. */
const OPTION_ID_PREFIX = 'hw-'

/** 대상 업무 1개에 적용할 하드웨어 대안의 조건과 곡선이다. */
export interface AppliedHardware {
  /** 대안 ID와 업무별 곡선을 제외한 조건이다. */
  readonly conditions: Omit<HardwareOptionInput, 'optionId' | 'workloads'>
  readonly workloadId: string
  readonly curve: HardwareWorkloadCurveInput
  /** 적용한 곡선의 발행 개정 ID다. 번들 스냅숏 곡선이면 없다. */
  readonly revisionId?: string
}

/**
 * 비교 결과의 하드웨어 행으로 적용할 조건을 만든다. 곡선과 운영점은 비교 화면의 대상 업무에만 적용한다. 추정 처리량
 * 하드웨어(A100)는 기준정보 대안이 이미 있고, 가격이 없거나 운영점이 측정 범위 밖이면, 비용을 산정할 수 없으므로,
 * 거부한다. 운영점이 업무의 응답 속도 목표이면, 거부 사유도 응답 속도 목표를 알린다.
 */
export function appliedHardwareOf(
  input: Pick<DecisionDraft, 'pricingCondition'>,
  view: HardwareComparisonViewDto,
  hardwareId: string,
): AppliedHardware {
  const path = `hardware.${hardwareId}`
  const row = view.hardware.find((item) => item.hardwareId === hardwareId)
  if (row === undefined) {
    return reject(path, 'UNKNOWN_HARDWARE', '비교 결과에 없는 하드웨어다')
  }
  const { curve, price } = row
  if (row.measurement !== 'curve' || curve === undefined) {
    return reject(
      path,
      'ESTIMATE_NOT_APPLICABLE',
      '추정 처리량 하드웨어는 기준정보 대안을 사용한다',
    )
  }
  if (price === undefined) {
    return reject(path, 'PRICE_REQUIRED', '가격을 입력하거나 선택해야 적용할 수 있다')
  }
  if (row.operating.status === 'out_of_range') {
    return reject(
      path,
      'OUT_OF_RANGE',
      view.operatingPointSource === 'workload_target'
        ? '업무의 응답 속도 목표가 하드웨어의 측정 범위 밖이다'
        : '운영점이 하드웨어의 측정 범위 밖이다',
    )
  }
  return {
    conditions: {
      hardwareId,
      hosting: hostingOf(price),
      modelKey: view.model.key,
      precision: view.precision,
      snapshotId: view.source.snapshotId,
      snapshotHash: view.source.contentHash,
      gpusPerUnit: row.gpusPerUnit,
      price: priceOf(input, price),
    },
    workloadId: view.workloadId,
    curve: { curveId: curve.id, operatingPoint: view.operatingPoint },
    ...(curve.revisionId === undefined ? {} : { revisionId: curve.revisionId }),
  }
}

/**
 * 시나리오에 하드웨어 대안을 적용한다. 곡선을 제외한 조건(하드웨어, 호스팅, 모델, 정밀도, 스냅숏, 임대 단위, 가격)이
 * 같은 대안이 있으면, 기존 대안에 업무 곡선을 추가하거나 바꾸고, 없으면, 새 대안을 끝에 추가한다. 새 대안의 ID는
 * 'hw-<하드웨어 ID>'이고, 기준정보 대안이나 다른 하드웨어 대안이 같은 ID를 사용하면, 순번을 붙인다. 업무의 선택은
 * 적용한 대안으로 바꾸고, 기준안은 바꾸지 않는다. 형식 5 시나리오는 형식 5를 유지하고, 같은 대안·업무의 성능 선택을
 * 적용한 곡선의 발행 개정으로 바꾼다(2C 5-6). 가동률은 같은 대안의 기존 선택 값을 사용하고, 없으면 기준정보의 GPU
 * 가동률(defaultUtilization)이다. 번들 스냅숏 곡선은 발행 개정이 없으므로, 같은 대안·업무의 선택을 제거한다.
 */
export function withHardwareOption<T extends ScenarioInput | DecisionDraft>(
  input: T,
  { conditions, workloadId, curve, revisionId }: AppliedHardware,
  releaseOptionIds: readonly string[],
  defaultUtilization: string,
): T {
  const options = input.hardwareOptions ?? []
  const existing = options.find((option) => hasSameConditions(option, conditions))
  const optionId =
    existing?.optionId ??
    nextOptionId(conditions.hardwareId, [
      ...releaseOptionIds,
      ...(input.apiOptions ?? []).map((option) => option.id),
      ...options.map((option) => option.optionId),
    ])
  const hardwareOptions =
    existing === undefined
      ? [...options, { optionId, ...conditions, workloads: { [workloadId]: curve } }]
      : options.map((option) =>
          option === existing
            ? { ...option, workloads: { ...option.workloads, [workloadId]: curve } }
            : option,
        )
  const references = input.references
  const existingSelections = references?.throughputSelections ?? []
  const selections = existingSelections.filter(
    (item) => !(item.optionId === optionId && item.workloadId === workloadId),
  )
  // 같은 업무에 다시 적용해도 사용자가 선택한 대안의 가동률을 유지한다.
  const utilization =
    existingSelections.find((item) => item.optionId === optionId)?.utilization ?? defaultUtilization
  return {
    ...input,
    ...('schemaVersion' in input
      ? { schemaVersion: scenarioSchemaVersionOf({ ...input, hardwareOptions }) }
      : {}),
    selection: { ...input.selection, [workloadId]: optionId },
    hardwareOptions,
    ...(references === undefined
      ? {}
      : {
          references: {
            ...references,
            throughputSelections:
              revisionId === undefined
                ? selections
                : [...selections, { optionId, workloadId, revisionId, utilization }],
          },
        }),
  }
}

/** 가격 항목의 공급업체로 호스팅을 정한다. 조직 견적은 공급업체가 없으므로, NeoCloud다. */
function hostingOf(price: AppliedGpuPriceDto): HardwareOptionHosting {
  const provider = price.entry?.provider
  return provider !== undefined && HYPERSCALER_PROVIDERS.includes(provider)
    ? 'hyperscaler'
    : 'neocloud'
}

/** 가격 항목의 단가 조건을 사용하고, 조건이 없는 가격(조직 견적, 참고 추정가)은 시나리오의 단가 조건을 사용한다. */
function priceOf(
  input: Pick<DecisionDraft, 'pricingCondition'>,
  price: AppliedGpuPriceDto,
): HardwarePriceInput {
  const { entry } = price
  const condition = RENTAL_PRICING_CONDITIONS.find((item) => item === entry?.pricingCondition)
  if (condition === undefined && input.pricingCondition === null)
    reject('pricingCondition', 'MISSING', 'GPU 가격의 단가 조건을 선택한다')
  return {
    hourlyPerGpu: price.hourlyPerGpu,
    source: price.source,
    pricingCondition: condition ?? input.pricingCondition!,
    ...(entry === undefined
      ? {}
      : { entryId: entry.id, sourceRef: entry.sourceRef, asOf: entry.asOf }),
  }
}

function hasSameConditions(
  option: HardwareOptionInput,
  conditions: AppliedHardware['conditions'],
): boolean {
  const same = (left: string, right: string) => normalizeDecimal(left) === normalizeDecimal(right)
  return (
    option.hardwareId === conditions.hardwareId &&
    option.hosting === conditions.hosting &&
    option.modelKey === conditions.modelKey &&
    option.precision === conditions.precision &&
    option.snapshotId === conditions.snapshotId &&
    option.snapshotHash === conditions.snapshotHash &&
    same(option.gpusPerUnit, conditions.gpusPerUnit) &&
    same(option.price.hourlyPerGpu, conditions.price.hourlyPerGpu) &&
    option.price.source === conditions.price.source &&
    option.price.pricingCondition === conditions.price.pricingCondition &&
    option.price.entryId === conditions.price.entryId
  )
}

function nextOptionId(hardwareId: string, taken: readonly string[]): string {
  const base = `${OPTION_ID_PREFIX}${hardwareId}`
  let candidate = base
  for (let count = 2; taken.includes(candidate); count += 1) {
    candidate = `${base}-${count}`
  }
  return candidate
}
