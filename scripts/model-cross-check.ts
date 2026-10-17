/**
 * Epoch AI 성능 스냅숏을 Artificial Analysis 자료와 비교하는 내부 교차 확인 도구다(pnpm models:cross-check).
 * Artificial Analysis 약관은 원자료의 공개 표시를 금지하므로, 응답은 저장소에 커밋하지 않는 .data/artificial-analysis/에만
 * 저장하고, 결과는 관리자 화면(터미널)에만 출력한다. 키는 .env.local의 ARTIFICIAL_ANALYSIS_API_KEY에서 읽고, 값은
 * 출력하지 않는다. 실행: pnpm models:cross-check [스냅숏 파일 경로]
 */
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { ArtificialAnalysisConnector } from '@/infrastructure/ingestion/artificial-analysis/connector'
import { orderInversions } from '@/infrastructure/ingestion/artificial-analysis/cross-check'
import mappingJson from '@/infrastructure/reference-data/model-benchmarks/model-mapping.json'
import {
  modelMappingSchema,
  modelPerformanceSnapshotSchema,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { writeJsonFile } from './lib/json-file'

const SNAPSHOT_DIR = 'src/infrastructure/reference-data/model-benchmarks'
const OUTPUT_DIR = '.data/artificial-analysis'

async function main(): Promise<void> {
  const snapshotPath = process.argv[2] ?? (await latestSnapshotPath())
  const snapshot = modelPerformanceSnapshotSchema.parse(
    JSON.parse(await readFile(snapshotPath, 'utf8')),
  )
  if (snapshot.schemaVersion === 3)
    throw new Error(
      '이 교차 확인기는 형식 1·2만 지원합니다. 형식3의 원천 지표를 구형 점수로 변환하지 않습니다.',
    )
  const mapping = modelMappingSchema.parse(mappingJson)
  const result = await new ArtificialAnalysisConnector({
    apiKey: process.env.ARTIFICIAL_ANALYSIS_API_KEY,
  }).getModels()
  await mkdir(OUTPUT_DIR, { recursive: true })
  const today = new Date().toISOString().slice(0, 10)
  await writeJsonFile(`${OUTPUT_DIR}/${today}-models.json`, result.raw)

  const aaBySlug = new Map(result.models.map((model) => [model.slug, model]))
  const slugOf = new Map<string, string | null | undefined>([
    ...mapping.catalog.map(
      ({ catalogModelId, artificialAnalysisSlug }) =>
        [`catalog:${catalogModelId}`, artificialAnalysisSlug] as const,
    ),
    ...mapping.selfHostCandidates.map(
      ({ benchmarkModelKey, artificialAnalysisSlug }) =>
        [`self_host_candidate:${benchmarkModelKey}`, artificialAnalysisSlug] as const,
    ),
  ])
  const paired = snapshot.models.map((model) => {
    const key =
      model.subject.kind === 'catalog'
        ? `catalog:${model.subject.catalogModelId}`
        : `self_host_candidate:${model.subject.benchmarkModelKey}`
    const slug = slugOf.get(key)
    const eci = model.scores.find(({ metric }) => metric === 'eci')
    return {
      name: model.sourceModel,
      slug,
      left: eci === undefined ? undefined : Number(eci.value),
      right: slug == null ? undefined : aaBySlug.get(slug)?.intelligenceIndex,
    }
  })
  const unmatched = paired.filter(({ slug }) => slug != null && !aaBySlug.has(slug))
  const inversions = orderInversions(paired)
  const compared = paired.filter(({ left, right }) => left !== undefined && right !== undefined)
  console.log(`비교 스냅숏: ${snapshot.snapshotId}(${snapshotPath})`)
  console.log(`원래 응답을 ${OUTPUT_DIR}/${today}-models.json에 저장했다(커밋하지 않는다).`)
  console.log(
    `두 지수가 모두 있는 모델 ${compared.length}개, 순서가 반대인 쌍 ${inversions.length}개`,
  )
  for (const { higher, lower } of inversions) {
    console.log(`순서 반대: ECI는 ${higher}가 높고, Artificial Analysis 지수는 ${lower}가 높다.`)
  }
  for (const { name, slug } of unmatched) {
    console.log(`Artificial Analysis 응답에 없는 slug: ${name}(${slug ?? ''})`)
  }
}

async function latestSnapshotPath(): Promise<string> {
  const files = (await readdir(SNAPSHOT_DIR)).filter((name) => name.endsWith('-epoch.json')).sort()
  const latest = files.at(-1)
  if (latest === undefined) {
    throw new Error('Epoch AI 스냅숏이 없다. 먼저 pnpm models:snapshot을 실행해야 한다.')
  }
  return `${SNAPSHOT_DIR}/${latest}`
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
