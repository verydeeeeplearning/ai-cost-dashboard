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
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { hardwareParityScenario, PARITY_SCENARIOS } from '../../support/scenarios'

const LEGACY_KEYS: Readonly<Record<string, string>> = {
  '전사 기본': 'run-963ec1fc0fe0b51f',
  '업무 단위 기본': 'run-6e7d3adef896d0c2',
}
/**
 * 엔진 1.2.0의 결과 문서에서 결론(decisions)을 제외하고, 계산 기록의 엔진 버전·입력 해시·실행 ID를 비운 문서의 해시다.
 * 1.3.0은 가격 검증 전 기준정보의 결론만 조건부로 바꾸므로, 금액과 근거는 1.2.0과 같아야 한다. 1.1.0과 1.2.0의 전체
 * 문서 동일성은 2C 1-2b의 고정 해시(커밋 ccc5900까지의 calculation-golden.test.ts)로 확인했다.
 */
const DECISION_FREE_HASHES_1_2_0: Readonly<Record<string, string>> = {
  '전사 기본': 'de8e4e22ed85ff947fed661379e7c641d799fd5a1b117039af941ee48581ac5f',
  '업무 단위 기본': '38cc6eac0f754a8949cefac57e9f2926d375c1374b1dfaee1cd8082e18cff9b8',
  '원화 표시와 기간별 예산': '52caabd7aeb03d574098639de1cab9975d9c3a6dc4b8a7aa8f0efd32d12f3e3e',
  '미산정 단가': '17edff528981d15e61a05dfc52d7f602c29e458d18a9ce52678162cf2c2a3d43',
  '좌석형 선택': '09be1de73eb78799716e942dfcf6043195e678dd80a88eb60cbcdd18bc65467d',
  'GPU 공유 비용 배분': 'bfc3ad5551693334ed852326c32285ada8f7720ad3092e9597b66c6b57bf16d8',
  '실험 설정': 'de8e4e22ed85ff947fed661379e7c641d799fd5a1b117039af941ee48581ac5f',
}

const CURRENT_KEYS: Readonly<Record<string, string>> = {
  '전사 기본': 'run-4eba08f4b9039d80',
  '업무 단위 기본': 'run-195183edc05ff282',
}
const CURRENT_RESULT_HASHES: Readonly<Record<string, string>> = {
  '원화 표시와 기간별 예산': '8e2fdc94572a2494887f2f61633b66a9503882fc167eae5438194f3e930f1dc5',
  '미산정 단가': 'ed44dbaffa393075de0b675732bb5e04406484bfd7ed4504f9c51d608e7fd33c',
  '좌석형 선택': '55e829875c07406e8876e08725acdbaf198a3d8c031be22ed91fe98f75361518',
  'GPU 공유 비용 배분': 'dcf95af24356e1ec0b7dfa92f0882cd5fcda4cc76936ab1ebe80836ed458d06c',
  '실험 설정': '790e23ace52d298a3aa160e8bf79cdfe1bbcc8060d4f91694f95a43c68c349b7',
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
      expect(run.engineVersion).toBe('1.3.0')
      if (CURRENT_KEYS[name] !== undefined) expect(run.calculationKey).toBe(CURRENT_KEYS[name])
      if (CURRENT_RESULT_HASHES[name] !== undefined)
        expect(run.resultHash).toBe(CURRENT_RESULT_HASHES[name])

      // 1.1.0의 입력 해시(실행 ID)는 유지하고, 결론을 제외한 문서는 1.2.0과 같아야 한다.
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
      const { record } = currentDocument
      const amounts = Object.fromEntries(
        Object.entries(currentDocument).filter(([key]) => key !== 'decisions'),
      )
      expect(
        await resultHashOf(
          {
            ...amounts,
            record: { ...record, engineVersion: '', inputHash: '', runId: '' },
          } as unknown as typeof currentDocument,
          hasher,
        ),
      ).toBe(DECISION_FREE_HASHES_1_2_0[name])
    },
  )

  it('형식 4 하드웨어 대안 시나리오의 서버 결과는 같은 스냅숏으로 계산한 브라우저 JSON 문서와 같다', async () => {
    const input = await hardwareParityScenario()
    const hardware = {
      benchmarks: createBundledBenchmarkRepository(),
      candidates: createBundledCandidateRepository(),
    }
    const run = await new CalculateRevision({
      referenceData,
      catalogMetadata: metadata,
      hasher,
      timer: { nowMs: () => 0 },
      ...hardware,
    }).execute({
      id: '00000000-0000-4000-8000-000000000702',
      organizationId: '00000000-0000-4000-8000-000000000201',
      revisionId: '00000000-0000-4000-8000-000000000602',
      input,
      requestedBy: '00000000-0000-4000-8000-000000000101',
      requestId: 'request-golden-hardware',
      createdAt: new Date('2026-09-29T00:00:00.000Z'),
    })
    // 브라우저 앱과 같이 번들 기준정보(JSON)와 번들 스냅숏으로 계산한다.
    const exported = valueOrThrow(
      await new ExportResultJson({
        referenceData: new JsonReferenceDataRepository(
          [workbookRelease],
          workbookRelease.releaseId,
        ),
        hasher,
        exporter: new JsonResultExporter(),
        ...hardware,
      }).execute(input),
    )
    const browserDocument = JSON.parse(exported.content)
    expect(input.schemaVersion).toBe(4)
    expect(run.status).toBe('completed')
    expect(run.resultDocument).toEqual(browserDocument)
    expect(run.calculationKey).toBe(browserDocument.record.runId)
    expect(run.resultHash).toBe(await resultHashOf(browserDocument, hasher))
  })
})
