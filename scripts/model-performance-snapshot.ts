/** 고정 대응으로 형식 2 성능 파일을 생성한다. 기존 파일은 덮어쓰지 않는다. */
import { readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import {
  EpochBenchmarkConnector,
  EPOCH_BENCHMARK_DATA_URL,
} from '@/infrastructure/ingestion/epoch/connector'
import { buildVersionedModelPerformanceSnapshot } from '@/infrastructure/ingestion/epoch/build-snapshot'
import { versionedEpochMappingSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { writeJsonFile } from './lib/json-file'

async function main() {
  const { values } = parseArgs({
    options: {
      mapping: { type: 'string' },
      archive: { type: 'string' },
      output: { type: 'string' },
    },
  })
  if (values.mapping === undefined)
    throw new Error(
      '형식 2의 고정 모델·대응 파일을 --mapping으로 지정해야 한다. 승인 개정 ID를 임의 생성하지 않는다.',
    )
  const settings = versionedEpochMappingSchema.parse(
    JSON.parse(await readFile(values.mapping, 'utf8')),
  )
  const data =
    values.archive === undefined
      ? await new EpochBenchmarkConnector().getBenchmarkData()
      : EpochBenchmarkConnector.parseArchive(
          await readFile(values.archive),
          EPOCH_BENCHMARK_DATA_URL,
          200,
          new Date(),
        )
  const snapshot = await buildVersionedModelPerformanceSnapshot(data, settings)
  const path =
    values.output ??
    `src/infrastructure/reference-data/model-benchmarks/${snapshot.snapshotId}.json`
  await mkdir(dirname(path), { recursive: true })
  const size = await writeJsonFile(path, snapshot, true)
  console.log(`스냅숏 ${snapshot.snapshotId}을 ${path}에 저장했다(${size}바이트).`)
  console.log(`원문 해시: ${snapshot.source.rawHash}, 내용 해시: ${snapshot.contentHash}`)
  console.log(
    `모델 ${snapshot.models.length}개, 미대응·지표 없음 ${snapshot.sourceExclusions.length}개`,
  )
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : '성능 스냅숏 생성에 실패했다.')
  process.exitCode = 1
})
