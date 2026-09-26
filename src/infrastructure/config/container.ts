import type { ScenarioRepository } from '@/application/ports/scenario-repository'
import type { ShareStateCodec } from '@/application/ports/share-state-codec'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import { ImportThroughputMeasurements } from '@/application/use-cases/import-throughput-measurements'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import { SwitchWorkloadSet } from '@/application/use-cases/switch-workload-set'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ThroughputCsvParser } from '@/infrastructure/import/throughput-csv-parser'
import {
  LocalStorageScenarioRepository,
  type ScenarioStorage,
} from '@/infrastructure/persistence/local-storage-scenario-repository'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

/** 화면이 사용하는 유스케이스와 어댑터다. */
export interface Container {
  readonly createDefaultScenario: CreateDefaultScenario
  readonly switchWorkloadSet: SwitchWorkloadSet
  readonly calculateScenario: CalculateScenario
  readonly buildDeploymentMix: BuildDeploymentMix
  readonly composeDecisionSummary: ComposeDecisionSummary
  readonly analyzeCrossover: AnalyzeCrossover
  readonly runOptimizationExperiments: RunOptimizationExperiments
  readonly exportResultCsv: ExportResultCsv
  readonly importThroughputMeasurements: ImportThroughputMeasurements
  readonly shareStateCodec: ShareStateCodec
  readonly scenarioRepository: ScenarioRepository
}

export interface ContainerOptions {
  /** 시나리오 저장소다. 지정하지 않으면 브라우저 저장소(localStorage)를 사용한다. */
  readonly storage?: () => ScenarioStorage
}

/**
 * 의존성을 조립한다(composition root). 저장소에 포함한 기준정보 릴리스를 생성할 때 한 번 검증하므로,
 * 릴리스 파일이 규칙을 위반하면 앱 시작 시점에 REFERENCE_DATA_INVALID 오류로 드러난다.
 */
export function createContainer(options: ContainerOptions = {}): Container {
  const referenceData = new JsonReferenceDataRepository(
    [workbookRelease],
    workbookRelease.releaseId,
  )
  const dependencies = { referenceData, hasher: new Sha256Hasher() }
  return Object.freeze({
    createDefaultScenario: new CreateDefaultScenario({ referenceData }),
    switchWorkloadSet: new SwitchWorkloadSet({ referenceData }),
    calculateScenario: new CalculateScenario(dependencies),
    buildDeploymentMix: new BuildDeploymentMix(dependencies),
    composeDecisionSummary: new ComposeDecisionSummary(dependencies),
    analyzeCrossover: new AnalyzeCrossover(dependencies),
    runOptimizationExperiments: new RunOptimizationExperiments(dependencies),
    exportResultCsv: new ExportResultCsv({ ...dependencies, exporter: new CsvResultExporter() }),
    importThroughputMeasurements: new ImportThroughputMeasurements({
      referenceData,
      parser: new ThroughputCsvParser(),
    }),
    shareStateCodec: new UrlShareStateCodec(),
    scenarioRepository: new LocalStorageScenarioRepository(
      options.storage ?? (() => globalThis.localStorage),
    ),
  })
}
