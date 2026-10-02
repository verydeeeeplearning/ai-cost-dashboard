import type { ScenarioRepository } from '@/application/ports/scenario-repository'
import type { ShareStateCodec } from '@/application/ports/share-state-codec'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { BuildReport } from '@/application/use-cases/build-report'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { DeleteScenario } from '@/application/use-cases/delete-scenario'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import { ExportResultJson } from '@/application/use-cases/export-result-json'
import { ImportThroughputMeasurements } from '@/application/use-cases/import-throughput-measurements'
import { CompareHardware } from '@/application/use-cases/compare-hardware'
import { CompareModelPerformance } from '@/application/use-cases/compare-model-performance'
import { ReadDecisionWorkloads } from '@/application/use-cases/read-decision-workloads'
import { SetDecisionBaseline } from '@/application/use-cases/set-decision-baseline'
import { ApplyApiCandidate } from '@/application/use-cases/apply-api-candidate'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { ListScenarios } from '@/application/use-cases/list-scenarios'
import { LoadScenario } from '@/application/use-cases/load-scenario'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { PreviewPriceImpact } from '@/application/use-cases/preview-price-impact'
import { ResolveCurrentDataBundle } from '@/application/use-cases/resolve-current-data-bundle'
import { SaveScenario } from '@/application/use-cases/save-scenario'
import {
  ChangeReferenceVersion,
  ListReferenceVersions,
} from '@/application/use-cases/reference-versions'
import { SwitchWorkloadSet } from '@/application/use-cases/switch-workload-set'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ThroughputCsvParser } from '@/infrastructure/import/throughput-csv-parser'
import {
  LocalStorageScenarioRepository,
  type ScenarioStorage,
} from '@/infrastructure/persistence/local-storage-scenario-repository'
import {
  HttpReferenceData,
  sameOriginJsonFetcher,
  type JsonFetcher,
} from '@/infrastructure/reference-data/http-reference-data'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { CryptoIdGenerator, SystemClock } from '@/infrastructure/system/system-services'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
  createBundledGpuPriceRepository,
  createBundledModelPerformanceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { HttpBenchmarkRepository } from '@/infrastructure/reference-data/http-benchmark-repository'
import { HttpExchangeRateReader } from '@/infrastructure/reference-data/http-exchange-rate-reader'
import { HttpGpuPriceCatalogRepository } from '@/infrastructure/reference-data/http-gpu-price-catalog-repository'
import {
  BundledCompanionData,
  BundledCurrentData,
  HttpCurrentDataRepository,
} from '@/infrastructure/reference-data/current-data'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import { HttpModelPerformanceRepository } from '@/infrastructure/reference-data/http-model-performance-repository'
import type { ModelPerformanceSource } from '@/application/reference-data/model-performance-snapshot'
import { ApplicationError } from '@/application/errors'
import { LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-benchmarks'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import {
  loadModelSampleCatalog,
  modelSampleRelease,
} from '@/infrastructure/reference-data/bundled-model-sample'

/** 화면이 사용하는 유스케이스와 어댑터다. */
export interface Container {
  readonly applyApiCandidate: ApplyApiCandidate
  readonly currentModelPerformance: (source: ModelPerformanceSource) => Promise<string | null>
  /** 공개 환율 개정 조회다(2C 6-4). 기준정보를 HTTP로 읽는 배포만 제공하고, 번들 배포는 null이다. */
  readonly exchangeRates: HttpExchangeRateReader | null
  readonly createDefaultScenario: CreateDefaultScenario
  readonly switchWorkloadSet: SwitchWorkloadSet
  readonly listReferenceVersions: ListReferenceVersions
  readonly changeReferenceVersion: ChangeReferenceVersion
  readonly calculateScenario: CalculateScenario
  readonly buildDeploymentMix: BuildDeploymentMix
  readonly composeDecisionSummary: ComposeDecisionSummary
  readonly analyzeCrossover: AnalyzeCrossover
  readonly runOptimizationExperiments: RunOptimizationExperiments
  readonly adoptImprovements: AdoptImprovements
  readonly saveScenario: SaveScenario
  readonly listScenarios: ListScenarios
  readonly loadScenario: LoadScenario
  readonly deleteScenario: DeleteScenario
  readonly exportResultCsv: ExportResultCsv
  readonly buildReport: BuildReport
  readonly exportResultJson: ExportResultJson
  readonly importThroughputMeasurements: ImportThroughputMeasurements
  readonly listModelCatalog: ListModelCatalog
  readonly compareHardware: CompareHardware
  readonly compareModelPerformance: CompareModelPerformance
  readonly readDecisionWorkloads: ReadDecisionWorkloads
  readonly setDecisionBaseline: SetDecisionBaseline
  /** 새 견적의 현재 자료 묶음이다. http 방식은 A2를, 번들 방식은 번들 기본 버전을 사용한다(2D 6-1). */
  readonly resolveCurrentDataBundle: ResolveCurrentDataBundle
  /** 새 가격 버전으로 바꿨을 때의 결론 영향이다(2D 6-3). */
  readonly previewPriceImpact: PreviewPriceImpact
  readonly applyHardwareOption: ApplyHardwareOption
  readonly shareStateCodec: ShareStateCodec
  readonly scenarioRepository: ScenarioRepository
}

export interface ContainerOptions {
  /** 시나리오 저장소다. 지정하지 않으면 브라우저 저장소(localStorage)를 사용한다. */
  readonly storage?: () => ScenarioStorage
  /**
   * 기준정보 방식이다. bundled(기본값)는 앱에 포함한 번들을, http는 발행한 가격 버전을 API(A2·P1·P2)로 읽는다. http
   * 방식도 조회 장애 때 같은 ID의 번들만 대체한다.
   */
  readonly catalogMode?: 'bundled' | 'http'
  /** http 방식의 조회 함수다. 지정하지 않으면 같은 출처의 fetch를 사용한다. */
  readonly fetchJson?: JsonFetcher
  /** 현재 탭의 조직 문맥이다. 실제 권한은 HTTP reader가 요청마다 검사한다. */
  readonly performanceContext?: () =>
    { readonly organizationId: string; readonly actorUserId: string } | undefined
}

/**
 * 의존성을 조립한다(composition root). 저장소에 포함한 기준정보 릴리스를 생성할 때 한 번 검증하므로,
 * 릴리스 파일이 규칙을 위반하면 앱 시작 시점에 REFERENCE_DATA_INVALID 오류로 드러난다. 반면 모델 목록은 계산에
 * 사용하지 않으므로, 모델 목록 JSON은 목록을 처음 조회할 때 따로 불러와 검증한다. 벤치마크 스냅숏, 자체 운영
 * 후보 목록, GPU 가격 목록, 모델 성능 스냅숏도 처음 조회할 때 불러온다.
 */
export function createContainer(options: ContainerOptions = {}): Container {
  const bundledReleases = new JsonReferenceDataRepository(
    [workbookRelease, modelSampleRelease],
    workbookRelease.releaseId,
  )
  const bundledCatalogs = new JsonModelCatalogRepository({
    [modelSampleRelease.releaseId]: loadModelSampleCatalog,
    [workbookRelease.releaseId]: () =>
      import('@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json').then(
        (module) => module.default,
      ),
  })
  const published =
    options.catalogMode === 'http'
      ? new HttpReferenceData({
          fetchJson: options.fetchJson ?? sameOriginJsonFetcher,
          hasher: new Sha256Hasher(),
          fallback: { referenceData: bundledReleases, catalogs: bundledCatalogs },
        })
      : null
  const referenceData = published ?? bundledReleases
  const catalogs = published ?? bundledCatalogs
  const bundledBenchmarks = createBundledBenchmarkRepository()
  const fetchJson = options.fetchJson ?? sameOriginJsonFetcher
  const httpCurrent =
    options.catalogMode === 'http' ? new HttpCurrentDataRepository(fetchJson) : null
  // HTTP 배포는 공개 발행 릴리스의 성능 스냅숏(K4)도 읽는다(2C 5-7). 번들 방식은 번들 스냅숏만 사용한다.
  const benchmarks =
    httpCurrent === null ? bundledBenchmarks : new HttpBenchmarkRepository(fetchJson, httpCurrent)
  const candidates = createBundledCandidateRepository()
  // 하드웨어 대안이 있는 시나리오만 벤치마크 스냅숏을 불러온다. 하드웨어 대안이 없으면, 스냅숏을 조회하지 않는다.
  const bundledPrices = createBundledGpuPriceRepository()
  // HTTP 배포는 공개 발행 릴리스의 GPU 시간 가격으로 만든 가격 목록(K5)도 읽는다(2D 7-3).
  const prices =
    httpCurrent === null
      ? bundledPrices
      : new HttpGpuPriceCatalogRepository(fetchJson, httpCurrent, bundledPrices)
  const bundledPerformance = createBundledModelPerformanceRepository()
  const httpPerformance =
    httpCurrent === null ? null : new HttpModelPerformanceRepository(fetchJson, httpCurrent)
  const performance = httpPerformance ?? bundledPerformance
  const dependencies = {
    referenceData,
    hasher: new Sha256Hasher(),
    benchmarks,
    candidates,
    modelPerformance: performance,
    performanceContext: options.performanceContext,
  }
  const bundledCurrent = new BundledCurrentData(bundledReleases, new BundledCompanionData())
  const scenarios = new LocalStorageScenarioRepository(
    options.storage ?? (() => globalThis.localStorage),
  )
  return Object.freeze({
    currentModelPerformance: async (source: ModelPerformanceSource) => {
      if (httpPerformance !== null) return httpPerformance.currentSnapshotId(source)
      if (source.scope?.kind === 'organization')
        throw new ApplicationError(
          'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
          '조직 성능은 발행 조회가 필요하다.',
        )
      return LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID
    },
    exchangeRates: httpCurrent === null ? null : new HttpExchangeRateReader(fetchJson),
    createDefaultScenario: new CreateDefaultScenario({ referenceData }),
    readDecisionWorkloads: new ReadDecisionWorkloads({ referenceData }),
    setDecisionBaseline: new SetDecisionBaseline(dependencies),
    applyApiCandidate: new ApplyApiCandidate(dependencies),
    switchWorkloadSet: new SwitchWorkloadSet({ referenceData }),
    listReferenceVersions: new ListReferenceVersions({ referenceData }),
    changeReferenceVersion: new ChangeReferenceVersion({ referenceData }),
    calculateScenario: new CalculateScenario(dependencies),
    buildDeploymentMix: new BuildDeploymentMix(dependencies),
    composeDecisionSummary: new ComposeDecisionSummary(dependencies),
    analyzeCrossover: new AnalyzeCrossover(dependencies),
    runOptimizationExperiments: new RunOptimizationExperiments(dependencies),
    adoptImprovements: new AdoptImprovements(dependencies),
    saveScenario: new SaveScenario({
      ...dependencies,
      scenarios,
      clock: new SystemClock(),
      ids: new CryptoIdGenerator(),
    }),
    listScenarios: new ListScenarios({ scenarios }),
    loadScenario: new LoadScenario({ ...dependencies, scenarios }),
    deleteScenario: new DeleteScenario({ scenarios }),
    exportResultCsv: new ExportResultCsv({ ...dependencies, exporter: new CsvResultExporter() }),
    buildReport: new BuildReport(dependencies),
    exportResultJson: new ExportResultJson({
      ...dependencies,
      exporter: new JsonResultExporter(),
    }),
    importThroughputMeasurements: new ImportThroughputMeasurements({
      referenceData,
      parser: new ThroughputCsvParser(),
    }),
    listModelCatalog: new ListModelCatalog({
      referenceData,
      catalogs,
      benchmarks,
      candidates,
      clock: new SystemClock(),
    }),
    compareHardware: new CompareHardware({ ...dependencies, prices }),
    compareModelPerformance: new CompareModelPerformance({
      ...dependencies,
      catalogs,
      prices,
      performance,
    }),
    previewPriceImpact: new PreviewPriceImpact(dependencies),
    resolveCurrentDataBundle: new ResolveCurrentDataBundle({
      current: httpCurrent ?? bundledCurrent,
      fallback: {
        referenceData: bundledReleases,
        benchmarks: bundledBenchmarks,
        gpuPrices: bundledPrices,
        modelPerformance: bundledPerformance,
      },
    }),
    applyHardwareOption: new ApplyHardwareOption({ ...dependencies, prices }),
    shareStateCodec: new UrlShareStateCodec(performance),
    scenarioRepository: scenarios,
  })
}
