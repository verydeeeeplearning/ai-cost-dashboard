import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import type { ExperimentStatus } from '@/application/dtos/experiments-view'
import {
  EXPERIMENT_SETTING_KEYS,
  type BatchProcessingSettingsInput,
  type CommitmentSettingsInput,
  type ContextReductionSettingsInput,
  type ExperimentSettingsInput,
  type GpuOperationsSettingsInput,
  type ModelRoutingSettingsInput,
  type PromptCachingSettingsInput,
  type ScenarioInput,
  type WorkloadExperimentSettingsInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  RENTAL_PRICING_CONDITIONS,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import {
  EXPERIMENT_KINDS,
  type ApplicabilityTarget,
  type Experiment,
  type ExperimentKind,
} from '@/domain/services/experiment'
import { Decimal } from '@/domain/value-objects/decimal'
import { required } from './required'
import { releaseOptionsAt, sourceOf } from './scenario-model'
import { decimalIssues, issue } from './scenario-validation'

export interface ExperimentAssessment {
  readonly kind: ExperimentKind
  readonly status: ExperimentStatus
  /** 입력해야 하는 값의 경로다. 예를 들어 'experiments.promptCaching.readShare'다. */
  readonly missing: readonly string[]
  readonly issues: readonly FieldIssue[]
  /** 적용 가능 여부를 판단할 실험이다. 켜짐 여부와 입력 값과 관계없이 만든다. */
  readonly target: ApplicabilityTarget
  /** 계산할 실험이다. 상태가 ready일 때만 있다. */
  readonly experiment?: Experiment
}

interface AssessmentContext {
  readonly input: ScenarioInput
  readonly release: ScopedRelease
  readonly options: readonly Pick<DeploymentOption, 'id' | 'kind'>[]
}

/** 입력 값 하나의 검사 결과다. 입력하지 않았거나 오류가 있으면 값이 없다. */
interface Field<T> {
  readonly value?: T
  readonly missing: readonly string[]
  readonly issues: readonly FieldIssue[]
}

/** 비율 값의 허용 범위다. 경계값을 허용하지 않는 쪽은 exclude로 표시한다. */
interface RatioRange {
  readonly min: Decimal
  readonly max?: Decimal
  readonly excludeMin?: boolean
  readonly excludeMax?: boolean
}

const SHARE: RatioRange = { min: Decimal.ZERO, max: Decimal.ONE }
const TOP_SHARE: RatioRange = { ...SHARE, excludeMax: true }
const REDUCTION: RatioRange = { ...SHARE, excludeMin: true, excludeMax: true }
const POSITIVE_SHARE: RatioRange = { ...SHARE, excludeMin: true }
const HEADROOM: RatioRange = { min: Decimal.ONE }

/**
 * 시나리오의 실험 설정을 검사하고 계산할 수 있는 실험을 도메인 실험으로 바꾼다. 켠 실험만 검사하며, 결과는
 * EXPERIMENT_KINDS 순서를 따른다. 시나리오 입력은 형식 검사(validateScenarioFields)를 통과해야 한다.
 */
export function assessExperiments(
  input: ScenarioInput,
  release: ScopedRelease,
  options: readonly Pick<DeploymentOption, 'id' | 'kind'>[] = release.options,
): readonly ExperimentAssessment[] {
  const context: AssessmentContext = { input, release, options }
  return Object.freeze(EXPERIMENT_KINDS.map((kind) => assessExperiment(kind, context)))
}

function assessExperiment(kind: ExperimentKind, context: AssessmentContext): ExperimentAssessment {
  const experiments = context.input.experiments ?? {}
  switch (kind) {
    case 'model_routing':
      return assessModelRouting(experiments.modelRouting, context)
    case 'context_reduction':
      return assessContextReduction(experiments.contextReduction, context)
    case 'prompt_caching':
      return assessPromptCaching(experiments.promptCaching, context)
    case 'batch_processing':
      return assessBatchProcessing(experiments.batchProcessing, context)
    case 'commitment':
      return assessCommitment(experiments.commitment, context)
    case 'gpu_operations':
      return assessGpuOperations(experiments.gpuOperations, context)
  }
}

function assessModelRouting(
  settings: ModelRoutingSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const option = context.options.find(({ id }) => id === settings?.routedOptionId)
  const target: ApplicabilityTarget = {
    kind: 'model_routing',
    ...(option === undefined || option.kind === 'seat' ? {} : { routedOptionId: option.id }),
  }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = pathOf('model_routing')
  const workloadIds = workloadField(settings, context, path)
  const topShare = ratioField(settings.topShare, `${path}.topShare`, TOP_SHARE)
  const routedPath = `${path}.routedOptionId`
  const routed: Field<string> =
    settings.routedOptionId === ''
      ? { missing: [routedPath], issues: [] }
      : option === undefined
        ? {
            missing: [],
            issues: [issue(routedPath, 'UNKNOWN_OPTION', '기준정보에 없는 배포 방식이다')],
          }
        : option.kind === 'seat'
          ? {
              missing: [],
              issues: [
                issue(routedPath, 'SEAT_OPTION', '좌석형 대안은 요청을 나눠 처리할 수 없다'),
              ],
            }
          : { value: option.id, missing: [], issues: [] }
  return assessed(target, [workloadIds, topShare, routed], [], () => ({
    kind: 'model_routing',
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    topShare: required(topShare.value, `${path}.topShare`),
    routedOptionId: required(routed.value, routedPath),
  }))
}

function assessContextReduction(
  settings: ContextReductionSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const target: ApplicabilityTarget = { kind: 'context_reduction' }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = pathOf('context_reduction')
  const workloadIds = workloadField(settings, context, path)
  const reduction = ratioField(settings.reduction, `${path}.reduction`, REDUCTION)
  return assessed(target, [workloadIds, reduction], [], () => ({
    kind: 'context_reduction',
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    reduction: required(reduction.value, `${path}.reduction`),
  }))
}

function assessPromptCaching(
  settings: PromptCachingSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const target: ApplicabilityTarget = { kind: 'prompt_caching' }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = pathOf('prompt_caching')
  const workloadIds = workloadField(settings, context, path)
  const readShare = ratioField(settings.readShare, `${path}.readShare`, SHARE)
  const writeShare = ratioField(settings.writeShare, `${path}.writeShare`, SHARE)
  const exceeded =
    readShare.value !== undefined &&
    writeShare.value !== undefined &&
    readShare.value.plus(writeShare.value).compare(Decimal.ONE) > 0
  return assessed(
    target,
    [workloadIds, readShare, writeShare],
    exceeded
      ? [issue(path, 'SHARE_SUM_EXCEEDED', '캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다')]
      : [],
    () => ({
      kind: 'prompt_caching',
      workloadIds: required(workloadIds.value, `${path}.workloadIds`),
      readShare: required(readShare.value, `${path}.readShare`),
      writeShare: required(writeShare.value, `${path}.writeShare`),
    }),
  )
}

function assessBatchProcessing(
  settings: BatchProcessingSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const target: ApplicabilityTarget = { kind: 'batch_processing' }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = pathOf('batch_processing')
  const workloadIds = workloadField(settings, context, path)
  const share = ratioField(settings.share, `${path}.share`, POSITIVE_SHARE)
  return assessed(target, [workloadIds, share], [], () => ({
    kind: 'batch_processing',
    workloadIds: required(workloadIds.value, `${path}.workloadIds`),
    share: required(share.value, `${path}.share`),
  }))
}

/**
 * 약정 조건 실험은 시나리오와 다른 단가 조건을 선택해야 한다. 새 단가 조건의 대안은 기준정보 대안을 새 단가 조건의
 * 기준정보 단가로 만든다. 하드웨어 대안은 입력한 단가 조건 1개의 가격만 있으므로, 실험에서 바꾸지 않는다.
 */
function assessCommitment(
  settings: CommitmentSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const target: ApplicabilityTarget = { kind: 'commitment' }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = `${pathOf('commitment')}.pricingCondition`
  const { pricingCondition } = settings
  if (pricingCondition === '') {
    return notReady(target, [path], [])
  }
  if (!RENTAL_PRICING_CONDITIONS.includes(pricingCondition)) {
    return notReady(target, [], [issue(path, 'INVALID_VALUE', '정의되지 않은 단가 조건이다')])
  }
  if (pricingCondition === context.input.pricingCondition) {
    return notReady(
      target,
      [],
      [issue(path, 'SAME_PRICING_CONDITION', '시나리오와 같은 단가 조건이다')],
    )
  }
  return assessed(target, [], [], () => ({
    kind: 'commitment',
    pricingCondition,
    repricedOptions: releaseOptionsAt(context.input, context.release, pricingCondition),
  }))
}

/**
 * GPU 운영 조건 실험은 가동률과 여유율 중 하나 이상을 입력해야 한다. 가동률은 기준정보 처리량 가정의 가동률을
 * 기준으로 적용한다.
 */
function assessGpuOperations(
  settings: GpuOperationsSettingsInput | undefined,
  context: AssessmentContext,
): ExperimentAssessment {
  const target: ApplicabilityTarget = { kind: 'gpu_operations' }
  if (settings?.enabled !== true) {
    return disabled(target)
  }
  const path = pathOf('gpu_operations')
  const utilizationPath = `${path}.utilization`
  const headroomPath = `${path}.headroomFactor`
  if (settings.utilization === '' && settings.headroomFactor === '') {
    return notReady(target, [utilizationPath, headroomPath], [])
  }
  const utilization =
    settings.utilization === ''
      ? undefined
      : ratioField(settings.utilization, utilizationPath, POSITIVE_SHARE)
  const headroom =
    settings.headroomFactor === ''
      ? undefined
      : ratioField(settings.headroomFactor, headroomPath, HEADROOM)
  const fields = [utilization, headroom].filter((field) => field !== undefined)
  const reference = context.release.gpuSizing
  return assessed(target, fields, [], () => {
    const headroomFactor =
      headroom === undefined ? undefined : required(headroom.value, headroomPath)
    const headroomSource =
      headroomFactor === undefined ? undefined : sourceOf(headroomFactor, reference.headroomFactor)
    return {
      kind: 'gpu_operations',
      ...(utilization === undefined
        ? {}
        : {
            utilization: {
              target: required(utilization.value, utilizationPath),
              base: reference.utilization.value,
              targetSourceRef: USER_INPUT_SOURCE,
              ...(reference.utilization.sourceRef === undefined
                ? {}
                : { baseSourceRef: reference.utilization.sourceRef }),
            },
          }),
      ...(headroomFactor === undefined ? {} : { headroomFactor }),
      ...(headroomSource === undefined ? {} : { headroomFactorSourceRef: headroomSource }),
    }
  })
}

function pathOf(kind: ExperimentKind): string {
  return `experiments.${EXPERIMENT_SETTING_KEYS[kind]}`
}

/** 실험을 적용할 업무다. 업무를 하나 이상 골라야 하고, 기준정보에 있는 업무를 한 번씩만 고를 수 있다. */
function workloadField(
  settings: WorkloadExperimentSettingsInput,
  context: AssessmentContext,
  base: string,
): Field<readonly string[]> {
  const path = `${base}.workloadIds`
  const { workloadIds } = settings
  const known = context.release.workloads.map(({ id }) => id)
  const issues = [
    ...(workloadIds.every((id) => known.includes(id))
      ? []
      : [issue(path, 'UNKNOWN_WORKLOAD', '기준정보에 없는 업무다')]),
    ...(workloadIds.some((id, index) => workloadIds.indexOf(id) !== index)
      ? [issue(path, 'DUPLICATE', '같은 업무를 두 번 골랐다')]
      : []),
  ]
  if (issues.length > 0) {
    return { missing: [], issues }
  }
  return workloadIds.length === 0
    ? { missing: [path], issues: [] }
    : { value: Object.freeze([...workloadIds]), missing: [], issues: [] }
}

/** 비율 값이다. 빈 문자열은 입력하지 않은 값이고, 경계값을 허용하지 않는 범위는 경계값을 범위 밖으로 판단한다. */
function ratioField(text: string, path: string, range: RatioRange): Field<Decimal> {
  if (text === '') {
    return { missing: [path], issues: [] }
  }
  const issues = decimalIssues(text, path, {
    min: range.min,
    ...(range.max === undefined ? {} : { max: range.max }),
  })
  if (issues.length > 0) {
    return { missing: [], issues }
  }
  const value = Decimal.parse(text)
  const excluded =
    (range.excludeMin === true && value.equals(range.min)) ||
    (range.excludeMax === true && range.max !== undefined && value.equals(range.max))
  return excluded
    ? { missing: [], issues: [issue(path, 'OUT_OF_RANGE', '허용 범위를 벗어났다')] }
    : { value, missing: [], issues: [] }
}

function disabled(target: ApplicabilityTarget): ExperimentAssessment {
  return Object.freeze({
    kind: target.kind,
    status: 'disabled',
    missing: Object.freeze([]),
    issues: Object.freeze([]),
    target: Object.freeze(target),
  })
}

/** 입력 값을 모두 검사한 결과다. 입력하지 않은 값과 입력 오류가 없으면 실험을 만들어 ready로 반환한다. */
function assessed(
  target: ApplicabilityTarget,
  fields: readonly Field<unknown>[],
  extraIssues: readonly FieldIssue[],
  build: () => Experiment,
): ExperimentAssessment {
  const missing = fields.flatMap((field) => field.missing)
  const issues = [...fields.flatMap((field) => field.issues), ...extraIssues]
  if (missing.length > 0 || issues.length > 0) {
    return notReady(target, missing, issues)
  }
  return Object.freeze({
    kind: target.kind,
    status: 'ready',
    missing: Object.freeze([]),
    issues: Object.freeze([]),
    target: Object.freeze(target),
    experiment: Object.freeze(build()),
  })
}

/** 계산하지 않는 실험이다. 입력 오류가 있으면 invalid, 입력하지 않은 값만 있으면 needs_input이다. */
function notReady(
  target: ApplicabilityTarget,
  missing: readonly string[],
  issues: readonly FieldIssue[],
): ExperimentAssessment {
  return Object.freeze({
    kind: target.kind,
    status: issues.length > 0 ? 'invalid' : 'needs_input',
    missing: Object.freeze([...missing]),
    issues: Object.freeze([...issues]),
    target: Object.freeze(target),
  })
}

/**
 * 계산할 실험의 정규 형태다. 실험 결과의 계산 실행 ID에 포함한다. 계산할 실험이 없으면 null을 반환해 다른 화면과
 * 같은 실행 ID를 사용하게 한다. 업무 순서와 수치 표기의 차이는 같은 값으로 정규화한다.
 */
export function experimentsExtraInput(
  assessments: readonly ExperimentAssessment[],
): Readonly<Record<string, unknown>> | null {
  const entries = assessments.flatMap(({ experiment }) =>
    experiment === undefined ? [] : [[experiment.kind, normalizedExperiment(experiment)] as const],
  )
  return entries.length === 0 ? null : Object.fromEntries(entries)
}

function normalizedExperiment(experiment: Experiment): Readonly<Record<string, unknown>> {
  const workloads = (ids: readonly string[]) => ids.toSorted()
  switch (experiment.kind) {
    case 'model_routing':
      return {
        workloadIds: workloads(experiment.workloadIds),
        topShare: experiment.topShare.toString(),
        routedOptionId: experiment.routedOptionId,
      }
    case 'context_reduction':
      return {
        workloadIds: workloads(experiment.workloadIds),
        reduction: experiment.reduction.toString(),
      }
    case 'prompt_caching':
      return {
        workloadIds: workloads(experiment.workloadIds),
        readShare: experiment.readShare.toString(),
        writeShare: experiment.writeShare.toString(),
      }
    case 'batch_processing':
      return {
        workloadIds: workloads(experiment.workloadIds),
        share: experiment.share.toString(),
      }
    case 'commitment':
      return { pricingCondition: experiment.pricingCondition }
    case 'gpu_operations':
      return {
        ...(experiment.utilization === undefined
          ? {}
          : { utilization: experiment.utilization.target.toString() }),
        ...(experiment.headroomFactor === undefined
          ? {}
          : { headroomFactor: experiment.headroomFactor.toString() }),
      }
  }
}

/**
 * 업무 묶음을 바꿀 때 유지하는 실험 설정이다. 실험을 적용할 업무는 새 묶음에 있는 업무만 남기고, 업무와 관계없는
 * 설정은 그대로 유지한다.
 */
export function experimentsForWorkloadSet(
  experiments: ExperimentSettingsInput,
  workloadIds: readonly string[],
): ExperimentSettingsInput {
  const scoped = <T extends WorkloadExperimentSettingsInput>(settings: T): T => ({
    ...settings,
    workloadIds: settings.workloadIds.filter((id) => workloadIds.includes(id)),
  })
  const { modelRouting, contextReduction, promptCaching, batchProcessing } = experiments
  return {
    ...experiments,
    ...(modelRouting === undefined ? {} : { modelRouting: scoped(modelRouting) }),
    ...(contextReduction === undefined ? {} : { contextReduction: scoped(contextReduction) }),
    ...(promptCaching === undefined ? {} : { promptCaching: scoped(promptCaching) }),
    ...(batchProcessing === undefined ? {} : { batchProcessing: scoped(batchProcessing) }),
  }
}
