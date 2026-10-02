import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import { compareText } from '@/application/mappers/canonical-json'
import {
  DECISION_SCENARIO_SCHEMA_VERSION,
  scenarioSchemaVersionOf,
} from '@/application/dtos/scenario-input'
import type {
  ApiOptionInput,
  HardwareOptionHosting,
  HardwareOptionInput,
  HardwareWorkloadCurveInput,
  ScenarioInput,
  ScenarioDemandInput,
  ScenarioWorkloadInput,
  ThroughputSelectionInput,
  VendorPriceSelectionInput,
  ThroughputSource,
} from '@/application/dtos/scenario-input'
import { apiOptionIssues, withVendorPrice } from './vendor-price-selection'
import { ApplicationError } from '@/application/errors'
import type {
  BenchmarkHardware,
  BenchmarkSnapshot,
  SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type {
  ApiOptionTemplate,
  AssumptionAdjustment,
  DeploymentOptionTemplate,
  GpuOptionTemplate,
  ReleasePeriod,
  ScopedRelease,
  SeatOptionTemplate,
  SourcedValue,
  WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  READINESS_FIELDS,
  seatBillingOf,
  type DeploymentOption,
  type GpuDeploymentOption,
  type GpuPurchase,
  type GpuRental,
  type OperationalReadiness,
  type RentalPricingCondition,
  type ResponseSpeed,
  type SeatSubscription,
  type WorkloadCurve,
} from '@/domain/entities/deployment-option'
import {
  createWorkload,
  type DemandProfileField,
  type Workload,
  type WorkloadDemandProfile,
} from '@/domain/entities/workload'
import { calculateDemand, type DemandField, type DemandResult } from '@/domain/services/demand'
import type { CostComponent } from '@/domain/value-objects/cost-boundary'
import { Decimal } from '@/domain/value-objects/decimal'
import { QUALITY_TIERS, type QualityTier } from '@/domain/value-objects/quality-tier'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import {
  createThroughputCurve,
  type ThroughputPoint,
} from '@/domain/value-objects/throughput-curve'
import { required } from './required'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { hasUnsupportedApiConditions } from '@/domain/services/api-cost'

export interface ScenarioPeriod {
  readonly periodId: string
  readonly label: string
  readonly months: Decimal
  readonly employees: Decimal
}

export interface ScenarioDemand {
  readonly workloadId: string
  readonly periodId: string
  readonly employees: Decimal
  /** 참여율이다. 업무별 사용자 수를 정한 업무에는 없다. */
  readonly participationRate?: Decimal
  readonly result: DemandResult
}

export interface ScenarioThroughput {
  /** 응답 속도 목표가 없는 업무에 적용하는 GPU당 월 처리량이다. */
  readonly tokensPerGpuPerMonth: Decimal
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
  /** 응답 속도별 GPU당 월 처리량이다. 응답 속도가 낮은 순서다. 없으면 응답 속도를 확인할 수 없다. */
  readonly curve?: readonly ThroughputPoint[]
}

/** 업무 하나의 기준정보, 계산용 엔터티, 시나리오의 요구 등급이다. */
export interface ScenarioWorkload {
  readonly template: WorkloadTemplate
  readonly workload: Workload
  /** null이면 품질 조건을 설정하지 않았다. 이때 계산용 엔터티는 가장 낮은 등급을 요구해 모든 대안을 비교한다. */
  readonly requiredTier: QualityTier | null
}

export interface ModelOptions {
  /** 민감도 분석에서 바꾸는 가정 하나다. */
  readonly adjustment?: AssumptionAdjustment
  /**
   * 기준정보 GPU 대안의 GPU당 월 처리량을 처리량 조작 값으로 바꾼다. 사용자가 조작한 값이므로, 추정값으로 표시한다.
   * 하드웨어 대안은 업무별 측정 곡선을 사용하므로, 바꾸지 않는다.
   */
  readonly throughput?: Decimal
}

/**
 * 하드웨어 대안을 계산 모델로 만들 때 사용하는 벤치마크 자료다. 시나리오 준비(prepareScenario)가 스냅숏의 내용
 * 해시와 곡선 조건을 검사한 뒤 전달한다.
 */
export interface HardwareReferences {
  /** 하드웨어 대안이 참조하는 스냅숏이다. */
  readonly snapshots: readonly BenchmarkSnapshot[]
  /** 하드웨어 대안의 품질 등급을 정하는 자체 운영 후보 모델이다. */
  readonly candidates: readonly SelfHostCandidate[]
}

/**
 * 시나리오 입력과 기준정보 릴리스를 계산 엔진의 입력 형식으로 해석한 결과다.
 * 업무, 기간, 배포 방식의 순서는 기준정보 릴리스의 순서를 따른다.
 */
export interface ScenarioModel {
  readonly release: ScopedRelease
  readonly input: ScenarioInput
  readonly periods: readonly ScenarioPeriod[]
  readonly workloadEntries: readonly ScenarioWorkload[]
  readonly workloads: readonly Workload[]
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly demands: readonly ScenarioDemand[]
  readonly throughput: ScenarioThroughput
  /** 기준정보 대안 뒤에 하드웨어 대안을 입력 순서로 둔다. */
  readonly options: readonly DeploymentOption[]
  /** 하드웨어 대안을 만든 벤치마크 자료다. 민감도 분석처럼 계산 모델을 다시 만들 때 같은 자료를 사용한다. */
  readonly hardware?: HardwareReferences
}

const LOWEST_TIER = QUALITY_TIERS[0]

/** 하드웨어 대안의 이름에 사용하는 호스팅 이름이다. 기준정보 GPU 대안의 이름 규칙('NeoCloud GPU · A100')을 따른다. */
const HOSTING_NAMES: Readonly<Record<HardwareOptionHosting, string>> = Object.freeze({
  hyperscaler: 'Hyperscaler',
  neocloud: 'NeoCloud',
})

/** 클라우드 임대 가격에 포함되는 비용 요소다. 같은 호스팅의 임대 대안이 기준정보에 없을 때 사용한다. */
const RENTAL_BUNDLED_COMPONENTS: readonly CostComponent[] = Object.freeze([
  'facility',
  'maintenance',
])

/** 검증한 업무·기간에서 수요만 만든다. 선택·기준 조합·배포 대안을 요구하지 않는다. */
export function buildScenarioDemand(
  input: ScenarioDemandInput,
  release: ScopedRelease,
  options: ModelOptions = {},
) {
  const { adjustment } = options
  const periods = release.periods.map((reference) => {
    const entered = Decimal.parse(
      required(
        input.periods.find(({ periodId }) => periodId === reference.periodId),
        `periods.${reference.periodId}`,
      ).employees,
    )
    const period: ScenarioPeriod = {
      periodId: reference.periodId,
      label: reference.label,
      months: reference.months.value,
      employees:
        adjustment?.kind === 'employees_multiplier' ? entered.times(adjustment.factor) : entered,
    }
    return { reference, period: Object.freeze(period) }
  })
  const workloads = release.workloads.map((template) => {
    const entry = required(
      input.workloads.find(({ workloadId }) => workloadId === template.id),
      `workloads.${template.id}`,
    )
    const profile = profileOf(template, entry, adjustment)
    const { responseTarget } = entry
    const workload = createWorkload({
      id: template.id,
      name: template.name,
      requiredTier: entry.requiredTier ?? LOWEST_TIER,
      dataRequirement: entry.dataRequirement,
      usageMode: template.usageMode.value,
      demandProfile: profile,
      ...(responseTarget === undefined
        ? {}
        : {
            responseTarget: createResponseTarget({
              outputTokens: Decimal.parse(responseTarget.outputTokens),
              completionSeconds: Decimal.parse(responseTarget.completionSeconds),
            }),
          }),
    })
    return { template, entry, profile, workload }
  })
  return Object.freeze({
    periods: Object.freeze(periods.map(({ period }) => period)),
    workloadEntries: Object.freeze(
      workloads.map(({ template, entry, workload }) =>
        Object.freeze({ template, workload, requiredTier: entry.requiredTier }),
      ),
    ),
    workloads: Object.freeze(workloads.map(({ workload }) => workload)),
    workloadsWithoutQualityCondition: Object.freeze(
      workloads
        .filter(({ entry }) => entry.requiredTier === null)
        .map(({ template }) => template.id),
    ),
    demands: Object.freeze(
      workloads.flatMap(({ template, entry, profile }) =>
        periods.map(({ reference, period }) => {
          const audience = audienceOf(template, entry, period, adjustment)
          const demand: ScenarioDemand = {
            workloadId: template.id,
            periodId: period.periodId,
            employees: period.employees,
            ...('participationRate' in audience
              ? { participationRate: audience.participationRate }
              : {}),
            result: calculateDemand({
              ...profile,
              ...audience,
              months: period.months,
              sourceRefs: demandSources(template, profile, reference, period, audience),
            }),
          }
          return Object.freeze(demand)
        }),
      ),
    ),
  })
}

/** 기존 견적의 검증한 입력에서 수요와 배포 대안을 만든다. 하드웨어가 있으면 고정 자료를 전달한다. */
export function buildScenarioModel(
  input: ScenarioInput,
  release: ScopedRelease,
  options: ModelOptions = {},
  hardware?: HardwareReferences,
): ScenarioModel {
  const { adjustment } = options
  const demand = buildScenarioDemand(input, release, options)
  const throughput = throughputOf(input, release, options)
  const apiOptions = concreteApiOptionsOf(input, release)
  const valuationDate =
    scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION
      ? input.references?.valuationDate
      : undefined
  const model: ScenarioModel = {
    release,
    input,
    ...demand,
    throughput,
    options: Object.freeze([
      ...release.options.map((template) =>
        optionOf(
          template,
          release,
          input.pricingCondition,
          throughput,
          vendorPricesOf(input),
          valuationDate,
        ),
      ),
      ...apiOptions,
      ...hardwareOptionsOf(input.hardwareOptions ?? [], {
        release,
        hardware,
        adjustment,
        selections: input.references?.throughputSelections ?? [],
        profileOf: (workloadId) =>
          required(
            demand.workloads.find((row) => row.id === workloadId),
            `workloads.${workloadId}`,
          ).demandProfile,
      }),
    ]),
    ...(hardware === undefined ? {} : { hardware }),
  }
  return Object.freeze(model)
}

/**
 * 기준정보 대안만 단가 조건으로 만든다. 약정 조건 실험은 기준정보 단가표가 있는 대안만 새 단가 조건으로 바꾸므로,
 * 입력한 단가 조건 1개의 가격만 있는 하드웨어 대안은 만들지 않는다.
 */
export function releaseOptionsAt(
  input: ScenarioInput,
  release: ScopedRelease,
  pricingCondition: RentalPricingCondition,
): readonly DeploymentOption[] {
  const throughput = throughputOf(input, release, {})
  const apiOptions = concreteApiOptionsOf(input, release)
  const valuationDate =
    scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION
      ? input.references?.valuationDate
      : undefined
  return Object.freeze([
    ...release.options.map((template) =>
      optionOf(
        template,
        release,
        pricingCondition,
        throughput,
        vendorPricesOf(input),
        valuationDate,
      ),
    ),
    ...apiOptions,
  ])
}

/** 구체 대안은 원본 가격을 공유하되 계산 ID·공급업체 선택은 독립 보존한다. */
export function concreteApiOptionsOf(
  input: Pick<ScenarioInput, 'schemaVersion' | 'apiOptions' | 'hardwareOptions' | 'references'>,
  release: ScopedRelease,
) {
  const issues = apiOptionIssues(input, release)
  if (issues.length > 0)
    throw new ApplicationError('INVALID_SCENARIO', '구체 API 대안의 근거가 잘못되었다.', issues)
  return (input.apiOptions ?? [])
    .toSorted((left, right) => compareText(left.id, right.id))
    .map((binding) => {
      const source = required(
        release.options.find(
          (option): option is ApiOptionTemplate =>
            option.kind === 'api' && option.id === binding.sourceOptionId,
        ),
        `apiOptions.${binding.id}.sourceOptionId`,
      )
      return apiOptionOf(
        source,
        release,
        vendorPricesOf(input),
        binding,
        input.references?.valuationDate,
      )
    })
}

interface HardwareContext {
  readonly release: ScopedRelease
  readonly hardware: HardwareReferences | undefined
  readonly adjustment: AssumptionAdjustment | undefined
  /** 형식 5의 성능 선택이다. 선택한 대안은 선택의 가동률을 사용한다(2C 5-4). */
  readonly selections: readonly ThroughputSelectionInput[]
  /** 업무의 수요 가정이다. 민감도 분석의 토큰 가정을 반영한 요청당 토큰으로 근사 여부를 정한다. */
  readonly profileOf: (workloadId: string) => WorkloadDemandProfile
}

/** 하드웨어 대안 1개가 참조하는 스냅숏, 후보 모델, 하드웨어다. */
export interface HardwareSource {
  readonly snapshot: BenchmarkSnapshot
  readonly candidate: SelfHostCandidate
  readonly device: BenchmarkHardware
}

/**
 * 하드웨어 대안을 입력 순서로 만든다. 이름은 호스팅과 하드웨어 이름이며('NeoCloud GPU · B200'), 같은 이름이 이미
 * 있으면, 순번을 붙인다('NeoCloud GPU · B200 (2)').
 */
export function hardwareOptionsOf(
  inputs: readonly HardwareOptionInput[],
  context: HardwareContext,
): GpuDeploymentOption[] {
  const counts = new Map<string, number>()
  return inputs.map((item) => {
    const source = hardwareSourceOf(item, context.hardware)
    const name = `${HOSTING_NAMES[item.hosting]} GPU · ${source.device.name}`
    const count = (counts.get(name) ?? 0) + 1
    counts.set(name, count)
    return hardwareOptionOf(item, source, count === 1 ? name : `${name} (${count})`, context)
  })
}

/** 하드웨어 대안이 참조하는 스냅숏, 후보 모델, 하드웨어를 찾는다. 시나리오 준비가 참조를 검사한 뒤에 호출한다. */
export function hardwareSourceOf(
  item: HardwareOptionInput,
  hardware: HardwareReferences | undefined,
): HardwareSource {
  const path = `hardwareOptions.${item.optionId}`
  const snapshot = required(
    hardware?.snapshots.find(({ snapshotId }) => snapshotId === item.snapshotId),
    `${path}.snapshotId`,
  )
  return {
    snapshot,
    candidate: required(
      hardware?.candidates.find(({ benchmarkModelKey }) => benchmarkModelKey === item.modelKey),
      `${path}.modelKey`,
    ),
    device: required(
      snapshot.hardware.find(({ id }) => id === item.hardwareId),
      `${path}.hardwareId`,
    ),
  }
}

/**
 * 하드웨어 대안 1개를 계산용 GPU 임대 대안으로 만든다. 품질 등급은 후보 모델의 등급이고, 처리 환경은 자체 관리
 * 환경이다. 반복 비용, 가격 포함 요소, 운영 준비 조건은 기준정보에서 호스팅이 같은 GPU 임대 대안의 값을 사용하고,
 * 그런 대안이 없으면, 반복 비용 없이 시설비와 유지보수비를 임대 가격에 포함한다. 여유율과 가동률은 기준정보의 GPU
 * 산정 규칙이다. 가격은 입력한 GPU당 시간 단가이며, 조직 견적에 출처가 없으면, 사용자 입력으로 기록한다.
 */
function hardwareOptionOf(
  item: HardwareOptionInput,
  { snapshot, candidate }: HardwareSource,
  name: string,
  context: HardwareContext,
): GpuDeploymentOption {
  const { release } = context
  const template = rentalTemplateOf(release, item.hosting)
  const { headroomFactor } = release.gpuSizing
  // 형식 5의 성능 선택이 있으면 선택의 가동률을 사용한다. 대안의 선택은 모두 같은 가동률이다(referenceSelectionIssues).
  const selected = context.selections.find(({ optionId }) => optionId === item.optionId)
  const utilization =
    selected === undefined
      ? release.gpuSizing.utilization
      : {
          value: Decimal.parse(selected.utilization),
          sourceRef: `benchmark-revision:${selected.revisionId}`,
        }
  const { price } = item
  const priceSourceRef =
    price.sourceRef ?? (price.source === 'org_quote' ? USER_INPUT_SOURCE : undefined)
  return createGpuOption({
    id: item.optionId,
    name,
    hardwareId: item.hardwareId,
    qualityTier: candidate.qualityTier,
    dataEnvironment: 'self_managed',
    currency: release.currency,
    hosting: item.hosting,
    recurringCosts:
      template?.recurringCosts.map(({ component, basis, amount, sourceRef }) => ({
        component,
        basis,
        amount,
        sourceRef,
      })) ?? [],
    bundledComponents: template?.bundledComponents ?? RENTAL_BUNDLED_COMPONENTS,
    ...(template === undefined ? {} : { readiness: readinessOf(template) }),
    capacity: {
      headroomFactor: headroomFactor.value,
      ...(headroomFactor.sourceRef === undefined
        ? {}
        : { headroomFactorSourceRef: headroomFactor.sourceRef }),
      gpusPerUnit: Decimal.parse(item.gpusPerUnit),
      measured: {
        workloads: Object.fromEntries(
          Object.entries(item.workloads).map(([workloadId, selection]) => [
            workloadId,
            workloadCurveOf(selection, snapshot, context.profileOf(workloadId), context.adjustment),
          ]),
        ),
        utilization: utilization.value,
        ...(utilization.sourceRef === undefined
          ? {}
          : { utilizationSourceRef: utilization.sourceRef }),
      },
    },
    acquisition: {
      kind: 'rental',
      pricingCondition: price.pricingCondition,
      billingUnit: 'gpu_hour',
      pricePerGpu: Decimal.parse(price.hourlyPerGpu),
      ...(priceSourceRef === undefined ? {} : { sourceRef: priceSourceRef }),
      priceSource: price.source,
    },
  })
}

/**
 * 하드웨어 대안과 호스팅이 같은 기준정보의 GPU 임대 대안이다. 하드웨어 대안은 해당 GPU 임대 대안의 반복 비용,
 * 가격 포함 요소, 운영 준비 조건을 사용한다. 같은 호스팅의 임대 대안이 없으면, 값이 없다.
 */
export function rentalTemplateOf(
  release: ScopedRelease,
  hosting: HardwareOptionHosting,
): GpuOptionTemplate | undefined {
  return release.options.find(
    (option): option is GpuOptionTemplate =>
      option.kind === 'gpu' && option.acquisition.kind === 'rental' && option.hosting === hosting,
  )
}

/**
 * 업무 1개의 측정 곡선이다. 업무의 요청당 입력·출력 토큰이 곡선의 측정 길이(ISL/OSL)와 다르면, 근사값이다(D2).
 * 처리량 민감도의 배수는 근사 곡선에만 적용한다. 측정 길이와 같은 곡선은 측정값이므로, 바꾸지 않는다.
 */
function workloadCurveOf(
  selection: HardwareWorkloadCurveInput,
  snapshot: BenchmarkSnapshot,
  profile: WorkloadDemandProfile,
  adjustment: AssumptionAdjustment | undefined,
): WorkloadCurve {
  const source = required(
    snapshot.curves.find(({ id }) => id === selection.curveId),
    `curves.${selection.curveId}`,
  )
  const { isl, osl } = source.key
  const approximated =
    isl === null ||
    osl === null ||
    !profile.inputTokensPerRequest.equals(Decimal.fromInteger(isl)) ||
    !profile.outputTokensPerRequest.equals(Decimal.fromInteger(osl))
  const factor =
    approximated && adjustment?.kind === 'throughput_multiplier' ? adjustment.factor : undefined
  return {
    curve: createThroughputCurve(
      source.points.map(({ interactivity, throughput }) => ({
        interactivity,
        throughput: factor === undefined ? throughput : throughput.times(factor),
      })),
    ),
    operatingPoint: Decimal.parse(selection.operatingPoint),
    approximated,
    sourceRef: curveSourceRefOf(snapshot, source),
  }
}

/** 곡선의 출처 문구다. 스냅숏의 출처와 ID, 하드웨어 구성, 측정 길이(ISL/OSL), 측정일이다. */
export function curveSourceRefOf(snapshot: BenchmarkSnapshot, curve: SnapshotCurve): string {
  const { key } = curve
  const configuration = [
    key.hardwareId,
    key.framework,
    key.specDecoding,
    key.precision,
    ...(key.disaggregated ? ['disaggregated'] : []),
  ].join(' ')
  return [
    snapshot.source.name,
    snapshot.snapshotId,
    configuration,
    `${key.isl}/${key.osl}`,
    key.date,
  ].join(' · ')
}

/**
 * 업무 수요 가정이다. 시나리오에서 바꾼 항목은 입력값을, 나머지는 기준정보 값을 사용한다.
 * 민감도 분석의 토큰 가정은 입력값보다 우선한다.
 */
function profileOf(
  template: WorkloadTemplate,
  entry: ScenarioWorkloadInput,
  adjustment: AssumptionAdjustment | undefined,
): WorkloadDemandProfile {
  const valueOf = (field: DemandProfileField) => {
    const entered = entry.demand?.[field]
    return entered === undefined ? template.demandProfile[field].value : Decimal.parse(entered)
  }
  const tokens =
    adjustment?.kind === 'workload_tokens' && adjustment.workloadId === template.id
      ? adjustment
      : {
          inputTokensPerRequest: valueOf('inputTokensPerRequest'),
          outputTokensPerRequest: valueOf('outputTokensPerRequest'),
        }
  return Object.freeze({
    requestsPerUserPerDay: valueOf('requestsPerUserPerDay'),
    inputTokensPerRequest: tokens.inputTokensPerRequest,
    outputTokensPerRequest: tokens.outputTokensPerRequest,
    multiplier: valueOf('multiplier'),
    workingDaysPerMonth: valueOf('workingDaysPerMonth'),
  })
}

/** 기간 하나의 사용자 수 입력이다. 직원 수 × 참여율이거나 업무별 사용자 수다. */
type Audience =
  { readonly employees: Decimal; readonly participationRate: Decimal } | { readonly users: Decimal }

/**
 * 기간 하나의 사용자 수 입력을 정한다. 참여율 배수를 적용해도 참여율은 1을 넘지 않고, 사용자 수 배수를 적용해도
 * 사용자 수는 기간 직원 수를 넘지 않는다. 배수는 해당 기준의 업무에만 적용한다.
 */
function audienceOf(
  template: WorkloadTemplate,
  entry: ScenarioWorkloadInput,
  period: ScenarioPeriod,
  adjustment: AssumptionAdjustment | undefined,
): Audience {
  const path = `${entry.workloadId}.${period.periodId}`
  if ('users' in template) {
    const users = Decimal.parse(required(entry.users?.[period.periodId], path))
    if (adjustment?.kind !== 'users_multiplier') {
      return { users }
    }
    return { users: capped(users.times(adjustment.factor), period.employees) }
  }
  const rate = Decimal.parse(required(entry.participationRates?.[period.periodId], path))
  const participationRate =
    adjustment?.kind === 'participation_multiplier'
      ? capped(rate.times(adjustment.factor), Decimal.ONE)
      : rate
  return { employees: period.employees, participationRate }
}

function capped(value: Decimal, limit: Decimal): Decimal {
  return value.compare(limit) > 0 ? limit : value
}

/** 근거에 기록할 원본 위치다. 기준정보 값과 다른 값은 사용자 입력으로 표시한다. */
function demandSources(
  template: WorkloadTemplate,
  profile: WorkloadDemandProfile,
  reference: ReleasePeriod,
  period: ScenarioPeriod,
  audience: Audience,
): Partial<Record<DemandField, string>> {
  const defaults = template.demandProfile
  const entries: [DemandField, string | undefined][] = [
    ...audienceSources(template, reference, period, audience),
    [
      'requestsPerUserPerDay',
      sourceOf(profile.requestsPerUserPerDay, defaults.requestsPerUserPerDay),
    ],
    [
      'inputTokensPerRequest',
      sourceOf(profile.inputTokensPerRequest, defaults.inputTokensPerRequest),
    ],
    [
      'outputTokensPerRequest',
      sourceOf(profile.outputTokensPerRequest, defaults.outputTokensPerRequest),
    ],
    ['multiplier', sourceOf(profile.multiplier, defaults.multiplier)],
    ['workingDaysPerMonth', sourceOf(profile.workingDaysPerMonth, defaults.workingDaysPerMonth)],
    ['months', sourceOf(period.months, reference.months)],
  ]
  return Object.fromEntries(entries.filter(([, sourceRef]) => sourceRef !== undefined))
}

function audienceSources(
  template: WorkloadTemplate,
  reference: ReleasePeriod,
  period: ScenarioPeriod,
  audience: Audience,
): [DemandField, string | undefined][] {
  const path = `${template.id}.${period.periodId}`
  if ('users' in audience) {
    const users = 'users' in template ? template.users[period.periodId] : undefined
    return [['users', sourceOf(audience.users, required(users, `${path}.users`))]]
  }
  const rate =
    'participationRates' in template ? template.participationRates[period.periodId] : undefined
  return [
    ['employees', sourceOf(period.employees, reference.employees)],
    [
      'participationRate',
      sourceOf(audience.participationRate, required(rate, `${path}.participationRates`)),
    ],
  ]
}

/** 입력한 값이 기준정보 값과 같으면 기준정보의 원본 위치이고, 다르면 사용자 입력 표시다. */
export function sourceOf(value: Decimal, reference: SourcedValue<Decimal>): string | undefined {
  return value.equals(reference.value) ? reference.sourceRef : USER_INPUT_SOURCE
}

export function throughputOf(
  input: Pick<ScenarioInput, 'throughput'>,
  release: ScopedRelease,
  options: ModelOptions,
): ScenarioThroughput {
  const base = baseThroughputOf(input, release, options.throughput)
  const { adjustment } = options
  if (adjustment?.kind !== 'throughput_multiplier') {
    return Object.freeze(base)
  }
  // 처리량 배수는 기본 처리량과 곡선의 처리량에 모두 적용한다.
  const scale = (value: Decimal) => value.times(adjustment.factor)
  return Object.freeze({
    ...base,
    tokensPerGpuPerMonth: scale(base.tokensPerGpuPerMonth),
    ...(base.curve === undefined
      ? {}
      : {
          curve: base.curve.map((point) => ({ ...point, throughput: scale(point.throughput) })),
        }),
  })
}

function baseThroughputOf(
  input: Pick<ScenarioInput, 'throughput'>,
  release: ScopedRelease,
  override: Decimal | undefined,
): ScenarioThroughput {
  if (override !== undefined) {
    return { tokensPerGpuPerMonth: override, source: 'estimated' }
  }
  if (input.throughput !== undefined) {
    const { tokensPerGpuPerMonth, source, sourceRef, measuredAt, curve } = input.throughput
    return {
      tokensPerGpuPerMonth: Decimal.parse(tokensPerGpuPerMonth),
      source,
      ...(sourceRef === undefined ? {} : { sourceRef }),
      ...(measuredAt === undefined ? {} : { measuredAt }),
      ...(curve === undefined
        ? {}
        : {
            curve: createThroughputCurve(
              curve.map((point) => ({
                interactivity: Decimal.parse(point.interactivity),
                throughput: Decimal.parse(point.tokensPerGpuPerMonth),
              })),
            ).points,
          }),
    }
  }
  const { value, source, sourceRef } = release.gpuSizing.throughput
  return { tokensPerGpuPerMonth: value, source, ...(sourceRef === undefined ? {} : { sourceRef }) }
}

/** 형식 5의 공급업체 가격 선택이다. 형식 1~4와 선택이 없는 입력은 빈 목록이다(2D 7-5). */
function vendorPricesOf(
  input: Pick<ScenarioInput, 'references'>,
): readonly VendorPriceSelectionInput[] {
  return input.references?.vendorPriceSelections ?? []
}

function optionBaseOf(template: DeploymentOptionTemplate, release: ScopedRelease) {
  return {
    id: template.id,
    name: template.name,
    qualityTier: template.qualityTier,
    dataEnvironment: template.dataEnvironment,
    currency: release.currency,
    recurringCosts: template.recurringCosts.map(({ component, basis, amount, sourceRef }) => ({
      component,
      basis,
      amount,
      sourceRef,
    })),
    bundledComponents: template.bundledComponents,
    readiness: readinessOf(template),
  }
}

function apiOptionOf(
  template: ApiOptionTemplate,
  release: ScopedRelease,
  vendorPrices: readonly VendorPriceSelectionInput[],
  binding?: ApiOptionInput,
  valuationDate?: string,
) {
  const base = optionBaseOf(template, release)
  const { inputPerMillion, outputPerMillion, sourceRef, cache, batch } = template.pricing
  const responseSpeed = responseSpeedOf(template.responseSpeed)
  return createApiOption({
    ...base,
    ...(binding === undefined
      ? {}
      : {
          id: binding.id,
          modelId: binding.modelId,
          sourceOptionId: binding.sourceOptionId,
          name: `${template.name} · ${binding.modelId}`,
        }),
    channel: template.channel,
    ...(template.priceSelection === undefined
      ? {}
      : {
          priceSelection: withVendorPrice(
            template.priceSelection,
            binding?.id ?? template.id,
            vendorPrices,
            valuationDate,
          ),
        }),
    pricing: {
      inputPerMillion,
      outputPerMillion,
      sourceRef,
      ...(cache === undefined
        ? {}
        : {
            cache: {
              readPerMillion: cache.readPerMillion,
              writePerMillion: cache.writePerMillion,
              ...(cache.sourceRef === undefined ? {} : { sourceRef: cache.sourceRef }),
            },
          }),
      ...(batch === undefined
        ? {}
        : {
            batch: { ...batch },
          }),
    },
    ...(responseSpeed === undefined ? {} : { responseSpeed }),
  })
}

/** 후보 비교는 API 대안만 해석하며 GPU·좌석 단가 조건을 생성하지 않는다. */
export function candidateApiOptions(
  release: ScopedRelease,
  vendorPrices: readonly VendorPriceSelectionInput[] = [],
  input?: Pick<ScenarioInput, 'apiOptions' | 'hardwareOptions' | 'references'>,
) {
  return Object.freeze([
    ...release.options
      .filter((template): template is ApiOptionTemplate => template.kind === 'api')
      .map((template) => apiOptionOf(template, release, vendorPrices)),
    ...(input === undefined ? [] : concreteApiOptionsOf({ ...input, schemaVersion: 6 }, release)),
  ])
}

function optionOf(
  template: DeploymentOptionTemplate,
  release: ScopedRelease,
  pricingCondition: RentalPricingCondition,
  throughput: ScenarioThroughput,
  vendorPrices: readonly VendorPriceSelectionInput[],
  valuationDate?: string,
): DeploymentOption {
  if (template.kind === 'api')
    return apiOptionOf(template, release, vendorPrices, undefined, valuationDate)
  const base = optionBaseOf(template, release)
  const priceSelection =
    template.priceSelection === undefined
      ? undefined
      : withVendorPrice(template.priceSelection, template.id, [], valuationDate)
  if (template.kind === 'seat') {
    return createSeatOption({
      ...base,
      subscription: subscriptionOf(template, pricingCondition),
      ...(priceSelection === undefined ? {} : { priceSelection }),
    })
  }
  const { curve } = throughput
  return createGpuOption({
    ...base,
    hosting: template.hosting,
    ...(priceSelection === undefined ? {} : { priceSelection }),
    capacity: {
      headroomFactor: release.gpuSizing.headroomFactor.value,
      ...(release.gpuSizing.headroomFactor.sourceRef === undefined
        ? {}
        : { headroomFactorSourceRef: release.gpuSizing.headroomFactor.sourceRef }),
      gpusPerUnit: template.gpusPerUnit.value,
      ...(template.gpusPerUnit.sourceRef === undefined
        ? {}
        : { gpusPerUnitSourceRef: template.gpusPerUnit.sourceRef }),
      throughput: {
        tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
        source: throughput.source,
        sourceRef: throughput.sourceRef,
        ...(curve === undefined ? {} : { curve: createThroughputCurve(curve) }),
      },
    },
    acquisition: acquisitionOf(template, pricingCondition),
  })
}

/** 기준정보의 API 응답 속도다. 값이 없으면 응답 속도를 확인할 수 없으므로 비워 둔다. */
function responseSpeedOf(reference: ApiOptionTemplate['responseSpeed']): ResponseSpeed | undefined {
  if (reference?.value === undefined) {
    return undefined
  }
  return {
    interactivity: reference.value,
    ...(reference.sourceRef === undefined ? {} : { sourceRef: reference.sourceRef }),
  }
}

/** 기준정보의 운영 준비 조건 중 값이 있는 항목만 계산용 대안에 넘긴다. 값이 없는 항목은 미확인이다. */
function readinessOf(template: DeploymentOptionTemplate): OperationalReadiness {
  return Object.fromEntries(
    READINESS_FIELDS.flatMap((field) => {
      const item = template.readiness?.[field]
      return item?.value === undefined
        ? []
        : [
            [
              field,
              {
                value: item.value,
                ...(item.sourceRef === undefined ? {} : { sourceRef: item.sourceRef }),
              },
            ],
          ]
    }),
  )
}

/** 임대 대안은 시나리오의 단가 조건에 해당하는 단가만 사용한다. 단가가 없으면 단가를 비워 둔다. */
function acquisitionOf(
  template: GpuOptionTemplate,
  pricingCondition: RentalPricingCondition,
): GpuRental | GpuPurchase {
  const { acquisition } = template
  if (acquisition.kind === 'purchase') {
    const { pricePerGpu, pricePerUnit, sourceRef } = acquisition
    return { kind: 'purchase', pricePerGpu, pricePerUnit, sourceRef }
  }
  const price = acquisition.prices.find((item) => item.pricingCondition === pricingCondition)
  return {
    kind: 'rental',
    pricingCondition,
    billingUnit: acquisition.billingUnit,
    pricePerGpu: price?.pricePerGpu,
    pricePerUnit: price?.pricePerUnit,
    ...(price?.commitmentMonths === undefined ? {} : { commitmentMonths: price.commitmentMonths }),
    ...(price?.upfrontPerUnit === undefined ? {} : { upfrontPerUnit: price.upfrontPerUnit }),
    ...(price?.billedHoursPerMonth === undefined
      ? {}
      : { billedHoursPerMonth: price.billedHoursPerMonth }),
    sourceRef: price?.sourceRef,
  }
}

/**
 * 좌석형 대안은 단가 조건으로 정한 결제 방식의 단가만 사용한다. 단가가 없으면 단가를 비워 두고, 원본 위치는
 * 최소 좌석 수의 원본 위치를 사용한다.
 */
function subscriptionOf(
  template: SeatOptionTemplate,
  pricingCondition: RentalPricingCondition,
): SeatSubscription {
  const billing = seatBillingOf(pricingCondition)
  const price = template.prices.find((item) => item.billing === billing)
  const sourceRef = price?.sourceRef ?? template.minimumSeats?.sourceRef
  return {
    billing,
    ...(price === undefined ? {} : { pricePerSeatPerMonth: price.pricePerSeatPerMonth }),
    ...(template.minimumSeats === undefined ? {} : { minimumSeats: template.minimumSeats.value }),
    ...(sourceRef === undefined ? {} : { sourceRef }),
  }
}

/** 계산에 필요한 단가가 있는지 확인한다. API 대안은 입력·출력 단가가 모두 있어야 한다. */
export function isPriced(option: DeploymentOption, workloads: readonly Workload[] = []): boolean {
  switch (option.kind) {
    case 'api':
      if (option.priceSelection !== undefined) {
        const contexts =
          workloads.length === 0
            ? [undefined]
            : workloads.map(({ demandProfile }) => demandProfile.inputTokensPerRequest)
        return contexts.some((context) =>
          (['input_token', 'output_token'] as const).every((dimension) => {
            const tokens = context?.isInteger() ? Number(context.toString()) : undefined
            const price = resolvePrice(
              {
                ...option.priceSelection!.query,
                dimension,
                ...(tokens === undefined || !Number.isSafeInteger(tokens)
                  ? {}
                  : { contextTokens: tokens }),
              },
              option.priceSelection!.revisions,
            )
            return price.status === 'resolved' && !hasUnsupportedApiConditions(price.price)
          }),
        )
      }
      return (
        option.pricing.inputPerMillion !== undefined &&
        option.pricing.outputPerMillion !== undefined
      )
    case 'gpu':
      return (
        option.acquisition.pricePerGpu !== undefined ||
        option.acquisition.pricePerUnit !== undefined
      )
    case 'seat':
      return option.subscription.pricePerSeatPerMonth !== undefined
  }
}
