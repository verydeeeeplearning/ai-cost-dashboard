import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { resultHashOf } from '@/application/platform/calculation/result-hash'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { toResultDocument } from '@/application/mappers/result-document'
import { reportOf } from '@/application/use-cases/build-report'
import {
  calculationHashAssumptions,
  prepareScenario,
} from '@/application/scenario/prepare-scenario'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { ExportResultJson } from '@/application/use-cases/export-result-json'
import { DbCatalogMetadata } from '@/infrastructure/db/repositories/db-catalog-metadata'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { PARITY_SCENARIOS } from '../../support/scenarios'

const LEGACY_KEYS: Readonly<Record<string, string>> = {
  '전사 기본': 'run-963ec1fc0fe0b51f',
  '업무 단위 기본': 'run-6e7d3adef896d0c2',
}
const LEGACY_RESULT_HASHES: Readonly<Record<string, string>> = {
  '원화 표시와 기간별 예산': '58fd88a3a7a3ecdfb1e451fd4d9644d5965749bf4b88c3cc60556fb4a7b84f19',
  '미산정 단가': 'e3e00f2c04bfccecca4019b09ea4c41bbf0b78824f9634ab506a3960995f3642',
  '좌석형 선택': 'b61c5dc5a5199b82f3ac6a1b3af25ffb808efb7fd4f8efc12bb0280dce68b00f',
  'GPU 공유 비용 배분': 'ef23520682af3ae427d48e2305c1e24d976b6b1e90a53599d494802d9d88a927',
  '실험 설정': '811b90659549ba0338e09aaf5d5546d5784aeb13ffd84936ea326468d9af96bd',
}

const CURRENT_KEYS: Readonly<Record<string, string>> = {
  '전사 기본': 'run-01a12986f32dc40a',
  '업무 단위 기본': 'run-f8674ed27a45c05e',
}
const CURRENT_RESULT_HASHES: Readonly<Record<string, string>> = {
  '원화 표시와 기간별 예산': 'b1d4b40c4f5d05eb0877619f0cf475c15215e6f5a0afdbd5e3f25c6cb4e9e71d',
  '미산정 단가': 'cf887ac85a63b2371427c397517ecc5d045bab01a3a54018feb4b796d5594e37',
  '좌석형 선택': '1838cf9110e8c520a9be7b2fa806d10f9c344cce31003eebe4cc9f2cf53af25d',
  'GPU 공유 비용 배분': 'a631e8d896a3bce793e0aa7d2bba76cfe984832bd3388e78fa8387a26b389c57',
  '실험 설정': '82987ea2396e3115cd58f1b2b58c64d96724798f83c28069cad5e04b2c735746',
}

describe('서버 계산의 고정 결과와 브라우저 JSON 동일성', () => {
  let database: TestDatabase
  let referenceData: DbReferenceDataRepository
  let metadata: DbCatalogMetadata
  const hasher = new Sha256Hasher()

  beforeAll(async () => {
    database = await createTestDatabase()
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(database.db),
        parser: new BundledReferenceReleaseParser(),
        hasher,
      }).execute({
        releaseDocument: workbookRelease,
        catalogDocument: workbookCatalog,
        isDefault: true,
      }),
    )
    referenceData = new DbReferenceDataRepository(database.db)
    metadata = new DbCatalogMetadata(database.db)
  })
  afterAll(async () => database.close())

  it.each(PARITY_SCENARIOS)(
    '%s 시나리오의 서버 결과는 브라우저 JSON 문서와 같다',
    async (name, input) => {
      const run = await new CalculateRevision({
        referenceData,
        catalogMetadata: metadata,
        hasher,
        timer: { nowMs: () => 0 },
      }).execute({
        id: '00000000-0000-4000-8000-000000000701',
        organizationId: '00000000-0000-4000-8000-000000000201',
        revisionId: '00000000-0000-4000-8000-000000000601',
        input,
        requestedBy: '00000000-0000-4000-8000-000000000101',
        requestId: 'request-golden',
        createdAt: new Date('2026-09-28T00:00:00.000Z'),
      })
      const exported = valueOrThrow(
        await new ExportResultJson({
          referenceData,
          hasher,
          exporter: new JsonResultExporter(),
        }).execute(input),
      )
      expect(run.status).toBe('completed')
      expect(run.resultDocument).toEqual(JSON.parse(exported.content))
      expect(run.engineVersion).toBe('1.2.0')
      if (CURRENT_KEYS[name] !== undefined) expect(run.calculationKey).toBe(CURRENT_KEYS[name])
      if (CURRENT_RESULT_HASHES[name] !== undefined)
        expect(run.resultHash).toBe(CURRENT_RESULT_HASHES[name])

      // 엔진 표기만 1.1.0으로 환원한 전체 문서가 기존 고정 해시와 같아야 한다.
      const prepared = await prepareScenario(input, { referenceData, hasher })
      const currentDocument = toResultDocument(reportOf(prepared), input)
      expect(currentDocument).toEqual(run.resultDocument)
      const legacyInputHash = await hasher.sha256Hex(
        canonicalJson({
          engineVersion: '1.1.0',
          releaseId: input.releaseId,
          ...calculationHashAssumptions(input, prepared.conversion),
        }),
      )
      const legacyRunId = `run-${legacyInputHash.slice(0, 16)}`
      if (LEGACY_KEYS[name] !== undefined) expect(legacyRunId).toBe(LEGACY_KEYS[name])
      if (LEGACY_RESULT_HASHES[name] !== undefined)
        expect(
          await resultHashOf(
            {
              ...currentDocument,
              record: {
                ...currentDocument.record,
                engineVersion: '1.1.0',
                inputHash: legacyInputHash,
                runId: legacyRunId,
              },
            },
            hasher,
          ),
        ).toBe(LEGACY_RESULT_HASHES[name])
    },
  )
})
