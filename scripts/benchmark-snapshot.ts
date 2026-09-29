/**
 * InferenceX 벤치마크 스냅숏을 만든다(pnpm benchmarks:snapshot). 먼저 자체 운영 후보 모델 목록을 읽고, 다음으로
 * InferenceX의 선택지, GPU 사양, 후보 모델별 벤치마크를 조회한다. 마지막으로 스냅숏 JSON을
 * src/infrastructure/reference-data/benchmarks/<조회일>-inferencex.json에 저장하고, 검토할 요약을 출력한다.
 * 조회일은 UTC 날짜다. 관리자는 요약을 검토한 뒤 파일을 커밋하고, 번들 저장소의 최신 스냅숏 ID를 갱신한다.
 */
import { stat, writeFile } from 'node:fs/promises'
import { format } from 'prettier'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { buildBenchmarkSnapshot } from '@/infrastructure/ingestion/inferencex/build-snapshot'
import { InferenceXConnector } from '@/infrastructure/ingestion/inferencex/connector'
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import { candidateModelsSchema } from '@/infrastructure/reference-data/candidate-models-schema'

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
  const path = `${OUTPUT_DIR}/${retrievedAt}-inferencex.json`
  await writeFile(path, await format(JSON.stringify(snapshot), { parser: 'json', printWidth: 100 }))
  const { size } = await stat(path)
  console.log(`스냅숏 ${snapshot.snapshotId}을 ${path}에 저장했다(${size}바이트).`)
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

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
