import {
  BASE_SCENARIO_SCHEMA_VERSION,
  GPU_PRICE_SOURCES,
  HARDWARE_OPTION_HOSTINGS,
  MAX_HARDWARE_OPTIONS,
  type HardwareOptionInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { RENTAL_PRICING_CONDITIONS } from '@/domain/entities/deployment-option'
import { decimalIssues, issue, oneOf, parseDecimal } from './field-issues'

/** 스냅숏 내용 해시의 형식이다. SHA-256의 소문자 16진 문자열이다. */
const CONTENT_HASH_PATTERN = /^[0-9a-f]{64}$/

/** 시나리오의 하드웨어 대안 ID다. 입력 순서를 따른다. */
export function hardwareOptionIds(input: ScenarioInput): string[] {
  return (input.hardwareOptions ?? []).map(({ optionId }) => optionId)
}

/**
 * 하드웨어 대안(형식 4)의 형식과 범위를 검사한다. 오류 경로는 'hardwareOptions.<대안 ID>.<필드>'다. 형식 3에 하드웨어
 * 대안이 있으면, 다른 항목을 검사하지 않고 버전 오류 1개만 반환한다. 또한 대안이 저장과 공유의 한도(20개)를 넘으면,
 * 대안 수 오류 1개만 반환하므로, 하드웨어 적용은 저장하거나 공유할 수 없는 시나리오를 만들지 않는다. 스냅숏에 곡선이
 * 있는지와 내용 해시가 같은지는 스냅숏을 읽을 때 검사한다.
 */
export function hardwareOptionIssues(
  input: Pick<ScenarioInput, 'schemaVersion' | 'hardwareOptions'>,
  release: ScopedRelease,
): FieldIssue[] {
  const options = input.hardwareOptions ?? []
  if (options.length === 0) {
    return []
  }
  if (input.schemaVersion === BASE_SCENARIO_SCHEMA_VERSION) {
    return [
      issue(
        'hardwareOptions',
        'UNSUPPORTED_VERSION',
        '하드웨어 대안은 형식 4~6에서 입력할 수 있다',
      ),
    ]
  }
  if (options.length > MAX_HARDWARE_OPTIONS) {
    return [
      issue(
        'hardwareOptions',
        'TOO_MANY_OPTIONS',
        `하드웨어 대안은 ${MAX_HARDWARE_OPTIONS}개까지 추가할 수 있다`,
      ),
    ]
  }
  const known = new Set(release.options.map(({ id }) => id))
  const workloadIds = release.workloads.map(({ id }) => id)
  return options.flatMap((option) => {
    const duplicate = known.has(option.optionId)
    known.add(option.optionId)
    return [
      ...(duplicate
        ? [
            issue(
              `hardwareOptions.${option.optionId}.optionId`,
              'DUPLICATE_OPTION',
              '다른 배포 방식과 같은 ID다',
            ),
          ]
        : []),
      ...optionFieldIssues(option, `hardwareOptions.${option.optionId}`, workloadIds),
    ]
  })
}

function optionFieldIssues(
  option: HardwareOptionInput,
  base: string,
  workloadIds: readonly string[],
): FieldIssue[] {
  const { price } = option
  return [
    ...(oneOf(option.hosting, HARDWARE_OPTION_HOSTINGS)
      ? []
      : [issue(`${base}.hosting`, 'INVALID_VALUE', '정의되지 않은 호스팅 방식이다')]),
    ...(CONTENT_HASH_PATTERN.test(option.snapshotHash)
      ? []
      : [issue(`${base}.snapshotHash`, 'INVALID_VALUE', '스냅숏 내용 해시 형식이 아니다')]),
    ...integerIssues(option.gpusPerUnit, `${base}.gpusPerUnit`),
    ...decimalIssues(price.hourlyPerGpu, `${base}.price.hourlyPerGpu`, { positive: true }),
    ...(oneOf(price.source, GPU_PRICE_SOURCES)
      ? []
      : [issue(`${base}.price.source`, 'INVALID_VALUE', '정의되지 않은 가격 출처다')]),
    ...(oneOf(price.pricingCondition, RENTAL_PRICING_CONDITIONS)
      ? []
      : [issue(`${base}.price.pricingCondition`, 'INVALID_VALUE', '정의되지 않은 단가 조건이다')]),
    ...workloadCurveIssues(option, base, workloadIds),
  ]
}

/** 임대 단위는 1 이상의 정수다. */
function integerIssues(text: string, path: string): FieldIssue[] {
  const issues = decimalIssues(text, path, { positive: true })
  if (issues.length > 0) {
    return issues
  }
  return parseDecimal(text)?.isInteger() === true
    ? []
    : [issue(path, 'NOT_INTEGER', '정수로 입력한다')]
}

/** 업무별 곡선은 1개 이상이고, 기준정보의 업무에만 적용하며, 곡선 ID와 양수 운영점이 있어야 한다. */
function workloadCurveIssues(
  option: HardwareOptionInput,
  base: string,
  workloadIds: readonly string[],
): FieldIssue[] {
  const entries = Object.entries(option.workloads)
  if (entries.length === 0) {
    return [issue(`${base}.workloads`, 'MISSING', '곡선을 적용한 업무가 없다')]
  }
  return entries.flatMap(([workloadId, curve]) => {
    const path = `${base}.workloads.${workloadId}`
    if (!workloadIds.includes(workloadId)) {
      return [issue(path, 'UNKNOWN_WORKLOAD', '기준정보에 없는 업무다')]
    }
    return [
      ...(curve.curveId === '' ? [issue(`${path}.curveId`, 'MISSING', '곡선 ID가 없다')] : []),
      ...decimalIssues(curve.operatingPoint, `${path}.operatingPoint`, { positive: true }),
    ]
  })
}
