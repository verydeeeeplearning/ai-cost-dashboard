import type { ModelWeights } from '@/application/dtos/model-catalog'
import { MODEL_PERFORMANCE_METRIC_IDS } from '@/application/reference-data/model-performance-snapshot'
import type {
  ModelPerformanceMetricId,
  ModelPerformanceSettings,
} from '@/application/dtos/model-performance-view'

// 모델 성능 비교 화면의 상태를 공유 주소의 값으로 바꾼다. 주소의 값은 사용자가 바꿀 수 있으므로, 읽을 때 형식이
// 다른 값과 알 수 없는 필드를 제거한다. 업무 ID가 시나리오에 있는지는 유스케이스가 검사한다.

export const MODELS_VIEWS = Object.freeze(['chart', 'table'] as const)
export type ModelsView = (typeof MODELS_VIEWS)[number]

/** 표의 정렬 기준이다. score와 qualityPerCost는 높은 순서, 나머지는 낮은 순서다. */
export const MODELS_SORTS = Object.freeze([
  'score',
  'blended',
  'requestCost',
  'qualityPerCost',
] as const)
export type ModelsSort = (typeof MODELS_SORTS)[number]

export interface ModelsScreenState {
  readonly settings: ModelPerformanceSettings
  readonly view: ModelsView
  readonly sort: ModelsSort
  readonly search?: string
  readonly candidateIds?: readonly string[]
}

const METRICS: readonly ModelPerformanceMetricId[] = MODEL_PERFORMANCE_METRIC_IDS
const WEIGHTS: readonly ModelWeights[] = ['open', 'closed']
const MAX_LENGTH = 4000
const MAX_TEXT = 200

/** 기본 상태이면, 빈 문자열이다. */
export function encodeModelsState(state: ModelsScreenState): string {
  const body = {
    ...(Object.keys(state.settings).length === 0 ? {} : { settings: state.settings }),
    ...(state.view === 'chart' ? {} : { view: state.view }),
    ...(state.sort === 'score' ? {} : { sort: state.sort }),
    ...(state.search ? { search: state.search } : {}),
    ...(state.candidateIds?.length ? { candidateIds: state.candidateIds } : {}),
  }
  return Object.keys(body).length === 0 ? '' : JSON.stringify(body)
}

export function decodeModelsState(text: string): Partial<ModelsScreenState> {
  if (text === '' || text.length > MAX_LENGTH) {
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (!isRecord(parsed)) {
    return {}
  }
  const raw = isRecord(parsed.settings) ? parsed.settings : {}
  const workloadId =
    typeof raw.workloadId === 'string' && raw.workloadId.length <= MAX_TEXT
      ? raw.workloadId
      : undefined
  const metric = METRICS.find((item) => item === raw.metric)
  const weights = WEIGHTS.find((item) => item === raw.weights)
  const settings: ModelPerformanceSettings = {
    ...(typeof raw.explorationReleaseId === 'string' &&
    raw.explorationReleaseId.length <= 128 &&
    /^[A-Za-z0-9._-]+$/.test(raw.explorationReleaseId)
      ? { explorationReleaseId: raw.explorationReleaseId }
      : {}),
    ...(typeof raw.snapshotId === 'string' &&
    raw.snapshotId.length <= 200 &&
    /^(epoch-\d{4}-\d{2}-\d{2}|mperf-[a-z0-9-]+-[a-f0-9]{64})$/.test(raw.snapshotId)
      ? { snapshotId: raw.snapshotId }
      : {}),
    ...(workloadId === undefined ? {} : { workloadId }),
    ...(metric === undefined ? {} : { metric }),
    ...(weights === undefined ? {} : { weights }),
  }
  const view = MODELS_VIEWS.find((item) => item === parsed.view)
  const sort = MODELS_SORTS.find((item) => item === parsed.sort)
  return {
    ...(Array.isArray(parsed.candidateIds)
      ? {
          candidateIds: [
            ...new Set(
              parsed.candidateIds.filter(
                (id): id is string =>
                  typeof id === 'string' && id.length <= 128 && /^[A-Za-z0-9._-]+$/.test(id),
              ),
            ),
          ].slice(0, 20),
        }
      : {}),
    ...(Object.keys(settings).length === 0 ? {} : { settings }),
    ...(view === undefined ? {} : { view }),
    ...(sort === undefined ? {} : { sort }),
    ...(typeof parsed.search === 'string' && parsed.search.length <= MAX_TEXT
      ? { search: parsed.search }
      : {}),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
