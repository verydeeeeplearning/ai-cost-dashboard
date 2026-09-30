/**
 * 모델 성능 스냅숏을 만든다(pnpm models:snapshot). 먼저 모델 대응표가 모델 목록과 자체 운영 후보를 모두 포함하는지
 * 확인하고, 다음으로 Epoch AI 벤치마크 자료(CC BY 4.0)를 내려받아 대응 모델의 ECI와 벤치마크 점수를 스냅숏으로
 * 만든다. 마지막으로 스키마를 검사한 뒤 src/infrastructure/reference-data/model-benchmarks/<조회일>-epoch.json에
 * 저장하고, 검토할 요약을 출력한다. 관리자는 요약을 검토한 뒤 파일을 커밋하고, 번들 저장소의 최신 스냅숏 ID와
 * 불러오기 목록을 갱신한다.
 */
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import {
  buildModelPerformanceSnapshot,
  mappingCoverageIssues,
} from '@/infrastructure/ingestion/epoch/build-snapshot'
import {
  EpochBenchmarkConnector,
  EpochSchemaError,
} from '@/infrastructure/ingestion/epoch/connector'
import { candidateModelsSchema } from '@/infrastructure/reference-data/candidate-models-schema'
import mappingJson from '@/infrastructure/reference-data/model-benchmarks/model-mapping.json'
import {
  modelMappingSchema,
  modelPerformanceSnapshotSchema,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { writeJsonFile } from './lib/json-file'

const OUTPUT_DIR = 'src/infrastructure/reference-data/model-benchmarks'

async function main(): Promise<void> {
  const mapping = modelMappingSchema.parse(mappingJson)
  const { candidates } = candidateModelsSchema.parse(candidateModels)
  const issues = mappingCoverageIssues(
    mapping,
    catalog.models.map(({ id }) => id),
    candidates,
  )
  if (issues.length > 0) {
    throw new Error(`모델 대응표를 먼저 갱신해야 한다.\n${issues.join('\n')}`)
  }
  const data = await new EpochBenchmarkConnector().getBenchmarkData()
  const snapshot = modelPerformanceSnapshotSchema.parse(
    buildModelPerformanceSnapshot(data, mapping),
  )
  const path = `${OUTPUT_DIR}/${snapshot.source.retrievedAt}-epoch.json`
  const size = await writeJsonFile(path, snapshot)
  const { request } = snapshot.source
  console.log(`스냅숏 ${snapshot.snapshotId}을 ${path}에 저장했다(${size}바이트).`)
  console.log(
    `조회: ${request.url} (${request.bytes}바이트, ECI ${request.rows.eci}행, 벤치마크 ${request.rows.benchmarks}행)`,
  )
  console.log(`원문 해시(SHA-256): ${request.sha256}`)
  console.log(`포함 모델 ${snapshot.models.length}개, 제외 ${snapshot.excluded.length}개`)
  for (const metric of snapshot.metrics) {
    const count = snapshot.models.filter(({ scores }) =>
      scores.some((score) => score.metric === metric.id),
    ).length
    console.log(`지표 ${metric.name}: 모델 ${count}개`)
  }
  for (const { subject, reason, note } of snapshot.excluded) {
    const id = subject.kind === 'catalog' ? subject.catalogModelId : subject.benchmarkModelKey
    console.log(`제외 ${id}: ${reason}${note === undefined ? '' : ` (${note})`}`)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  if (error instanceof EpochSchemaError) {
    for (const { path, message } of error.issues.slice(0, 20)) {
      console.error(`- ${path}: ${message}`)
    }
  }
  process.exitCode = 1
})
