import { ApplicationError } from '@/application/errors'
import { z } from 'zod'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { buildMetrTimeHorizonDocument } from '@/infrastructure/ingestion/metr/normalize'
import { parseModelPerformanceSnapshot } from './json-model-performance-repository'
import type { ModelPerformanceSnapshotV3 } from '@/application/reference-data/model-performance-v3'
import pinned from './model-benchmarks/metr/2026-10-13-pinned.json'

export const METR_TIME_HORIZON_SUITES = ['TH1.0', 'TH1.1'] as const
export type MetrTimeHorizonSuite = (typeof METR_TIME_HORIZON_SUITES)[number]
const profiles = {
  'TH1.0': {
    url: 'https://metr.org/assets/benchmark_results_1_0.yaml',
    rawHash: 'f15fd2f13cd8d28f06f5430fabf21dcd1284193ec152bdedc34e11dcc525df66',
    projectionHash: 'f33b867045233847e379da8466183c14d439fc99fa4fce54c9e3c2e737fa245f',
  },
  'TH1.1': {
    url: 'https://metr.org/assets/benchmark_results_1_1.yaml',
    rawHash: 'aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9',
    projectionHash: 'a763861f102813d214292272d06cee9e07f4bb270ea6167f4cebbbefa7c2128e',
  },
} as const
const assetSchema = z.strictObject({
  format: z.literal('metr-pinned-public-reference/1'),
  entries: z
    .array(
      z.strictObject({
        suite: z.enum(METR_TIME_HORIZON_SUITES),
        url: z.url(),
        retrievedAt: z.iso.datetime({ offset: true }),
        rawHash: z.string(),
        projectionHash: z.string(),
        rawDocument: z.string().max(30000),
        projectionDocument: z.string().max(30000),
        referenceRights: z.literal('unconfirmed'),
      }),
    )
    .length(2),
})

export async function getPinnedMetrTimeHorizonDocument(
  suite: MetrTimeHorizonSuite,
  load: () => Promise<unknown> = async () => pinned,
) {
  const parsed = assetSchema.safeParse(await load())
  if (!parsed.success)
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 고정 출처 형식이 다릅니다.')
  const rows = parsed.data.entries.filter((entry) => entry.suite === suite)
  const profile = profiles[suite]
  if (rows.length !== 1 || !profile)
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 고정 suite가 없습니다.')
  const row = rows[0]!
  const hasher = new Sha256Hasher()
  if (
    row.url !== profile.url ||
    row.rawHash !== profile.rawHash ||
    row.projectionHash !== profile.projectionHash ||
    (await hasher.sha256Hex(row.rawDocument)) !== profile.rawHash ||
    (await hasher.sha256Hex(row.projectionDocument)) !== profile.projectionHash
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', '승인한 METR 원문·투영 bytes와 다릅니다.')
  let document: unknown
  try {
    document = JSON.parse(row.projectionDocument)
  } catch {
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 읽기 투영을 확인해야 합니다.')
  }
  return buildMetrTimeHorizonDocument(document, {
    ...row,
    bytes: new TextEncoder().encode(row.rawDocument).byteLength,
  })
}

export async function loadPinnedMetrTimeHorizonDocument(
  snapshotId: string,
): Promise<unknown | null> {
  for (const suite of METR_TIME_HORIZON_SUITES) {
    const document = await getPinnedMetrTimeHorizonDocument(suite)
    if (document.snapshotId === snapshotId) return document
  }
  return null
}

/** 원 YAML과 읽기 투영의 해시를 따로 확인합니다. 자료 조회는 이용 권리 허가가 아닙니다. */
export async function readPinnedMetrTimeHorizons(
  suite: MetrTimeHorizonSuite,
  load: () => Promise<unknown> = async () => pinned,
): Promise<ModelPerformanceSnapshotV3> {
  const document = await getPinnedMetrTimeHorizonDocument(suite, load)
  const result = await parseModelPerformanceSnapshot(document.snapshotId, document)
  if (result.schemaVersion !== 3)
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 형식3 자료가 필요합니다.')
  return result
}
