import type { HardwareOptionInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, type FieldIssue } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import type {
  BenchmarkSnapshot,
  SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import { issue } from './field-issues'
import type { HardwareReferences } from './scenario-model'

/** 하드웨어 대안의 벤치마크 자료를 조회하는 저장소다. 하드웨어 대안이 있는 시나리오를 계산할 때 필요하다. */
export interface HardwareSources {
  readonly benchmarks?: BenchmarkRepository
  readonly candidates?: SelfHostCandidateRepository
}

/**
 * 의존성에서 하드웨어 대안의 벤치마크 저장소만 선택한다. 저장 개정본의 계산처럼 다른 의존성과 함께 받은 저장소를
 * 계산 준비(prepareScenario)에 전달할 때 사용하며, 없는 저장소는 포함하지 않는다.
 */
export function hardwareSourcesOf({ benchmarks, candidates }: HardwareSources): HardwareSources {
  return {
    ...(benchmarks === undefined ? {} : { benchmarks }),
    ...(candidates === undefined ? {} : { candidates }),
  }
}

/** 조회한 벤치마크 자료와 하드웨어 대안의 검사 결과다. */
export interface LoadedHardware {
  readonly references: HardwareReferences
  readonly issues: readonly FieldIssue[]
}

/**
 * 하드웨어 대안이 참조하는 벤치마크 스냅숏과 자체 운영 후보 모델을 조회하고, 계산에 사용할 수 있는지 검사한다.
 * 하드웨어 대안이 없으면, 조회하지 않는다. 저장소가 없으면, REFERENCE_DATA_UNAVAILABLE로 거부하고, 스냅숏이 없거나
 * 내용 해시가 입력과 다르거나, 후보 모델·하드웨어·곡선이 스냅숏과 맞지 않으면, 필드 경로와 함께 issues에 기록한다.
 */
export async function loadHardwareReferences(
  input: Pick<ScenarioInput, 'hardwareOptions' | 'references'>,
  sources: HardwareSources,
): Promise<LoadedHardware | undefined> {
  const options = input.hardwareOptions ?? []
  if (options.length === 0) {
    return undefined
  }
  const { benchmarks, candidates } = sources
  if (benchmarks === undefined || candidates === undefined) {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      '하드웨어 대안의 벤치마크 자료를 조회할 수 없다.',
    )
  }
  const snapshotIds = [...new Set(options.map(({ snapshotId }) => snapshotId))]
  const [snapshots, candidateList] = await Promise.all([
    Promise.all(snapshotIds.map((snapshotId) => snapshotOf(benchmarks, snapshotId))),
    candidates.listCandidates(),
  ])
  const found = snapshots.filter((snapshot) => snapshot !== undefined)
  return {
    references: { snapshots: found, candidates: candidateList },
    issues: [
      ...options.flatMap((option) => referenceIssues(option, found, candidateList)),
      ...selectionIssues(input, found),
    ],
  }
}

/**
 * 형식 5의 성능 선택이 하드웨어 대안의 곡선과 같은 발행 개정인지 확인한다(2C 5-4). 발행 릴리스 스냅숏의 곡선만 개정
 * ID가 있으므로, 번들 스냅숏 곡선의 선택은 거부한다. 없는 대안·업무는 referenceSelectionIssues가 기록하므로 건너뛴다.
 */
function selectionIssues(
  input: Pick<ScenarioInput, 'hardwareOptions' | 'references'>,
  snapshots: readonly BenchmarkSnapshot[],
): FieldIssue[] {
  return (input.references?.throughputSelections ?? []).flatMap((selection) => {
    const option = input.hardwareOptions?.find(({ optionId }) => optionId === selection.optionId)
    const workload = option?.workloads[selection.workloadId]
    const snapshot = snapshots.find(({ snapshotId }) => snapshotId === option?.snapshotId)
    if (option === undefined || workload === undefined || snapshot === undefined) return []
    const curve = snapshot.curves.find(({ id }) => id === workload.curveId)
    return curve === undefined || curve.revisionId === selection.revisionId
      ? []
      : [
          issue(
            `references.throughputSelections.${selection.optionId}.${selection.workloadId}.revisionId`,
            'REVISION_MISMATCH',
            '선택한 성능 개정이 하드웨어 대안의 발행 곡선과 다르다',
          ),
        ]
  })
}

/** 스냅숏을 조회한다. 스냅숏이 없으면, 값이 없고, 나머지 오류는 그대로 던진다. */
async function snapshotOf(
  benchmarks: BenchmarkRepository,
  snapshotId: string,
): Promise<BenchmarkSnapshot | undefined> {
  try {
    return await benchmarks.getSnapshot(snapshotId)
  } catch (error) {
    if (error instanceof ApplicationError && error.code === 'BENCHMARK_SNAPSHOT_NOT_FOUND') {
      return undefined
    }
    throw error
  }
}

function referenceIssues(
  option: HardwareOptionInput,
  snapshots: readonly BenchmarkSnapshot[],
  candidates: readonly SelfHostCandidate[],
): FieldIssue[] {
  const path = `hardwareOptions.${option.optionId}`
  const snapshot = snapshots.find(({ snapshotId }) => snapshotId === option.snapshotId)
  if (snapshot === undefined) {
    return [issue(`${path}.snapshotId`, 'UNKNOWN_SNAPSHOT', '벤치마크 스냅숏이 없다')]
  }
  return [
    ...(snapshot.contentHash === option.snapshotHash
      ? []
      : [
          issue(
            `${path}.snapshotHash`,
            'SNAPSHOT_HASH_MISMATCH',
            '스냅숏의 내용 해시가 입력과 다르다',
          ),
        ]),
    ...(candidates.some(({ benchmarkModelKey }) => benchmarkModelKey === option.modelKey)
      ? []
      : [issue(`${path}.modelKey`, 'UNKNOWN_MODEL', '자체 운영 후보 모델이 아니다')]),
    ...(snapshot.hardware.some(({ id }) => id === option.hardwareId)
      ? []
      : [issue(`${path}.hardwareId`, 'UNKNOWN_HARDWARE', '스냅숏에 없는 하드웨어다')]),
    ...Object.entries(option.workloads).flatMap(([workloadId, { curveId }]) => {
      const curvePath = `${path}.workloads.${workloadId}.curveId`
      const curve = snapshot.curves.find(({ id }) => id === curveId)
      if (curve === undefined) {
        return [issue(curvePath, 'UNKNOWN_CURVE', '스냅숏에 없는 곡선이다')]
      }
      return measures(curve, option)
        ? []
        : [
            issue(
              curvePath,
              'CURVE_MISMATCH',
              '하드웨어 대안의 모델·하드웨어·정밀도로 측정한 고정 길이 곡선이 아니다',
            ),
          ]
    }),
  ]
}

/** 곡선이 하드웨어 대안의 모델, 하드웨어, 정밀도로 측정한 고정 길이 곡선이면, true다. */
function measures(curve: SnapshotCurve, option: HardwareOptionInput): boolean {
  const { key } = curve
  return (
    key.model === option.modelKey &&
    key.hardwareId === option.hardwareId &&
    key.precision === option.precision &&
    key.benchmarkType === 'fixed' &&
    key.isl !== null &&
    key.osl !== null
  )
}
