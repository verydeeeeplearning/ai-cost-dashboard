import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ExportTable, ExportedFile, ResultExporter } from '@/application/ports/result-exporter'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import { ExportResultCsv } from '@/application/use-cases/export-result-csv'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'

const exporter: ResultExporter = {
  exportTable: (_table: ExportTable, baseName: string): ExportedFile => ({
    fileName: `${baseName}.csv`,
    mimeType: 'text/csv',
    content: '',
  }),
}

type Runner = (
  dependencies: { referenceData: FakeReferenceDataRepository; hasher: FakeHasher },
  input: ScenarioInput,
) => Promise<Result<unknown>>

describe('기준정보 릴리스 고정', () => {
  it.each<[string, Runner]>([
    ['CalculateScenario', (deps, input) => new CalculateScenario(deps).execute(input)],
    ['BuildDeploymentMix', (deps, input) => new BuildDeploymentMix(deps).execute(input)],
    ['ComposeDecisionSummary', (deps, input) => new ComposeDecisionSummary(deps).execute(input)],
    ['AnalyzeCrossover', (deps, input) => new AnalyzeCrossover(deps).execute(input)],
    ['ExportResultCsv', (deps, input) => new ExportResultCsv({ ...deps, exporter }).execute(input)],
  ])('%s는 실행마다 기준정보 릴리스를 한 번만 조회한다', async (_name, run) => {
    // Arrange
    const dependencies = {
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    }

    // Act
    const result = await run(dependencies, syntheticScenario())

    // Assert
    expect(result.ok).toBe(true)
    expect(dependencies.referenceData.requestedReleaseIds).toEqual(['synthetic-release'])
  })
})
