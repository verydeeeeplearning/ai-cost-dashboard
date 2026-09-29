import type { CrossoverSettings } from '@/application/dtos/crossover-view'
import type { ModelCatalogDto, ModelCatalogQuery } from '@/application/dtos/model-catalog'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type {
  ApiOptionTemplate,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { BuildReport } from '@/application/use-cases/build-report'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { DeleteScenario } from '@/application/use-cases/delete-scenario'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { ListScenarios } from '@/application/use-cases/list-scenarios'
import { LoadScenario } from '@/application/use-cases/load-scenario'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import { SaveScenario } from '@/application/use-cases/save-scenario'
import type { ExperimentSettingsInput } from '@/application/dtos/scenario-input'
import type { ScenarioLibraryServices } from '@/presentation/components/scenario-library'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  FakeScenarioRepository,
  FixedClock,
  SequenceIdGenerator,
  releaseWithDiscounts,
  syntheticRelease,
  syntheticScenario,
} from './application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from './benchmarks'
import { catalogRelease, FakeModelCatalogRepository } from './catalog'
import { d } from './values'

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

/**
 * 화면 DTO를 계산하는 의존성이다. 하드웨어 대안이 있는 시나리오도 계산하도록 합성 벤치마크 저장소를 함께 둔다.
 * 하드웨어 대안이 없는 시나리오는 벤치마크 자료를 조회하지 않는다.
 */
function fixtureDependencies(release: ScopedRelease) {
  return {
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
    candidates: new FakeSelfHostCandidateRepository(),
  }
}

/** 합성 기준정보로 계산한 화면 DTO다. 화면 컴포넌트 테스트에 사용한다. */
export async function mixFixture(
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const dependencies = fixtureDependencies(release)
  const [overview, view] = await Promise.all([
    new CalculateScenario(dependencies).execute(scenario).then(valueOf),
    new BuildDeploymentMix(dependencies).execute(scenario).then(valueOf),
  ])
  return { scenario, overview, view }
}

/** 합성 기준정보로 계산한 의사결정 요약 DTO다. */
export async function summaryFixture(
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const dependencies = fixtureDependencies(release)
  const [overview, summary] = await Promise.all([
    new CalculateScenario(dependencies).execute(scenario).then(valueOf),
    new ComposeDecisionSummary(dependencies).execute(scenario).then(valueOf),
  ])
  return { scenario, overview, summary }
}

/** 합성 기준정보로 만든 보고서 DTO다. */
export async function reportFixture(
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const report = await new BuildReport({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
    .execute(scenario)
    .then(valueOf)
  return { scenario, report }
}

/** Balanced 등급의 두 번째 API 대안이다. 백만 토큰당 입력 $2, 출력 $4다. */
const premiumApi: ApiOptionTemplate = {
  kind: 'api',
  id: 'api-premium',
  name: 'API 프리미엄',
  model: 'model-premium',
  channel: 'closed',
  qualityTier: 'balanced',
  dataEnvironment: 'provider_managed',
  pricing: { inputPerMillion: d('2'), outputPerMillion: d('4'), sourceRef: 'Price!premium' },
  recurringCosts: [],
  bundledComponents: ['facility', 'maintenance'],
}

/** 전환 지점 화면용 합성 기준정보다. Balanced 등급에 API 대안 2개와 GPU 임대 대안이 있어 곡선이 3개다. */
export function crossoverRelease(): ScopedRelease {
  const base = syntheticRelease()
  return syntheticRelease({ options: [...base.options, premiumApi] })
}

/** 합성 기준정보로 계산한 전환 지점 DTO다. 대안 이름은 시나리오 개요에서 가져온다. */
export async function crossoverFixture(
  settings: CrossoverSettings = {},
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = crossoverRelease(),
) {
  const dependencies = fixtureDependencies(release)
  const [overview, view] = await Promise.all([
    new CalculateScenario(dependencies).execute(scenario).then(valueOf),
    new AnalyzeCrossover(dependencies).execute(scenario, settings).then(valueOf),
  ])
  return { scenario, overview, view }
}

/**
 * 캐시·배치 단가가 있는 합성 기준정보로 계산한 최적화 실험 DTO다. 선택 조합의 누적 금액은 $35,520이다.
 */
export async function experimentsFixture(
  experiments: ExperimentSettingsInput = {},
  scenario: ScenarioInput = syntheticScenario(),
  release: ScopedRelease = releaseWithDiscounts(),
) {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  }
  const input: ScenarioInput = { ...scenario, experiments }
  const [overview, view] = await Promise.all([
    new CalculateScenario(dependencies).execute(input).then(valueOf),
    new RunOptimizationExperiments(dependencies).execute(input).then(valueOf),
  ])
  return { scenario: input, overview, view }
}

/** 같은 업무(agent)에 캐시 사용과 배치 처리를 적용한 설정이다. 실험 간 중복 효과는 $382.5다. */
export const OVERLAPPING_EXPERIMENTS: ExperimentSettingsInput = {
  promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0.1' },
  batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
}

/**
 * 메모리 저장소와 합성 기준정보로 만든 시나리오 저장 유스케이스다. 저장 시각은 2026-09-26T09:00:00.000Z이고, 새 ID는
 * 'scenario-1'부터 차례로 만든다.
 */
export function libraryServices(
  scenarios: FakeScenarioRepository = new FakeScenarioRepository(),
): ScenarioLibraryServices {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  }
  const save = new SaveScenario({
    ...dependencies,
    scenarios,
    clock: new FixedClock(),
    ids: new SequenceIdGenerator(),
  })
  const list = new ListScenarios({ scenarios })
  const load = new LoadScenario({ ...dependencies, scenarios })
  const remove = new DeleteScenario({ scenarios })
  return {
    saveScenario: (request) => save.execute(request),
    listScenarios: () => list.execute(),
    loadScenario: (id) => load.execute(id),
    deleteScenario: (id) => remove.execute(id),
  }
}

/** 저장소에 넣을 저장 항목이다. */
export function savedEntry(
  id: string,
  name: string,
  savedAt: string,
  scenario: ScenarioInput = syntheticScenario(),
) {
  return { id, name, savedAt, scenario }
}

/** 합성 기준정보와 합성 모델 목록으로 만든 모델 목록 유스케이스다. */
export function catalogLister(): ListModelCatalog {
  return new ListModelCatalog({
    referenceData: new FakeReferenceDataRepository(catalogRelease()),
    catalogs: new FakeModelCatalogRepository(),
  })
}

/** 합성 모델 목록으로 조회한 모델 목록 DTO다. */
export async function catalogFixture(query: ModelCatalogQuery = {}): Promise<ModelCatalogDto> {
  return valueOf(await catalogLister().execute(query))
}
