/**
 * InferenceX 벤치마크 스냅숏을 만든다(pnpm benchmarks:snapshot). 먼저 자체 운영 후보 모델 목록을 읽고, 다음으로
 * InferenceX의 선택지, GPU 사양, 후보 모델별 벤치마크를 조회한다. 마지막으로 스냅숏을 저장소 규칙으로 검사한 뒤,
 * 스냅숏 JSON을 src/infrastructure/reference-data/benchmarks/<조회일>-inferencex.json에, 모델 목록 화면이 사용하는
 * 측정 범위 요약을 <조회일>-inferencex-summary.json에 저장하고, 검토할 요약을 출력한다. 조회일은 UTC 날짜다.
 * 관리자는 요약을 검토한 뒤 파일을 커밋하고, 번들 저장소의 최신 스냅숏 ID와 불러오기 목록을 갱신한다.
 */
import { stat, writeFile } from 'node:fs/promises'
import { format } from 'prettier'
import { summarizeSnapshot } from '@/application/reference-data/benchmark-snapshot'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { buildBenchmarkSnapshot } from '@/infrastructure/ingestion/inferencex/build-snapshot'
import { InferenceXConnector } from '@/infrastructure/ingestion/inferencex/connector'
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import { candidateModelsSchema } from '@/infrastructure/reference-data/candidate-models-schema'
import { JsonBenchmarkRepository } from '@/infrastructure/reference-data/json-benchmark-repository'

const OUTPUT_DIR = 'src/infrastructure/reference-data/benchmarks'

async function main(): Promise<void> {
  const { candidates } = candidateModelsSchema.parse(candidateModels)
  const connector = new InferenceXConnector()
  const options = await connector.getOptions()
  const gpuSpecs = await connector.getGpuSpecs()
  const retrievedAt = options.request.retrievedAt.slice(0, 10)
  const models = []
  for (const candidate of candidates) {
    const known = options.data.models.find(({ name }) => name === candidate.benchmarkModelName)
    if (known === undefined || !known.dbKeys.includes(candidate.benchmarkModelKey)) {
      throw new Error(
        `InferenceX 선택지에 없는 모델이다: ${candidate.benchmarkModelName}(${candidate.benchmarkModelKey})`,
      )
    }
    models.push({
      key: candidate.benchmarkModelKey,
      displayName: candidate.benchmarkModelName,
      response: await connector.getBenchmarks(candidate.benchmarkModelName),
    })
  }
  const snapshot = await buildBenchmarkSnapshot(
    { retrievedAt, options, gpuSpecs, models },
    new Sha256Hasher(),
  )
  // 번들 저장소와 같은 규칙(곡선 ID, 곡선 규칙, 하드웨어 목록)으로 검사한 뒤 저장한다.
  const checked = await new JsonBenchmarkRepository(
    { [snapshot.snapshotId]: async () => snapshot },
    snapshot.snapshotId,
  ).getSnapshot()
  const path = `${OUTPUT_DIR}/${retrievedAt}-inferencex.json`
  const summaryPath = `${OUTPUT_DIR}/${retrievedAt}-inferencex-summary.json`
  await writeJson(path, snapshot)
  await writeJson(summaryPath, { schemaVersion: 1, ...summarizeSnapshot(checked) })
  const { size } = await stat(path)
  const { size: summarySize } = await stat(summaryPath)
  console.log(`스냅숏 ${snapshot.snapshotId}을 ${path}에 저장했다(${size}바이트).`)
  console.log(`측정 범위 요약을 ${summaryPath}에 저장했다(${summarySize}바이트).`)
  console.log(`내용 해시: ${snapshot.contentHash}`)
  for (const request of snapshot.source.requests) {
    const rows = request.rows === undefined ? '' : `, 행 ${request.rows}개`
    console.log(`조회: ${request.url} (${request.bytes}바이트${rows})`)
  }
  for (const model of snapshot.models) {
    const curves = snapshot.curves.filter((curve) => curve.model === model.key)
    const hardware = new Set(curves.map(({ hardwareId }) => hardwareId))
    const points = curves.reduce((sum, curve) => sum + curve.points.length, 0)
    const excluded = snapshot.excluded
      .filter((item) => item.model === model.key)
      .map(({ reason, count }) => `${reason} ${count}`)
      .join(', ')
    console.log(
      `${model.displayName}: 곡선 ${curves.length}개, 하드웨어 ${hardware.size}종, 측정점 ${points}개, 제외 ${excluded || '없음'}`,
    )
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, await format(JSON.stringify(value), { parser: 'json', printWidth: 100 }))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
