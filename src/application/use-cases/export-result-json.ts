import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { toResultDocument } from '@/application/mappers/result-document'
import type { DocumentExporter, ExportedFile } from '@/application/ports/result-exporter'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { reportOf } from './build-report'

export interface ExportJsonDependencies extends ScenarioDependencies {
  readonly exporter: DocumentExporter
}

/**
 * 보고서 읽기 모델을 JSON 결과 문서로 내보낸다. 보고서와 같은 준비 결과를 사용하므로 계산 실행 ID와 금액은 화면과
 * 같다. 파일 이름에 계산 실행 ID를 포함한다.
 */
export class ExportResultJson {
  constructor(private readonly dependencies: ExportJsonDependencies) {}

  execute(input: ScenarioInput): Promise<Result<ExportedFile>> {
    return runUseCase(async () => {
      const report = reportOf(await prepareScenario(input, this.dependencies))
      return this.dependencies.exporter.exportDocument(
        toResultDocument(report, input),
        `ai-cost-${report.record.runId}`,
      )
    })
  }
}
