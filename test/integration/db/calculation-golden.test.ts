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
import { HttpBenchmarkRepository } from '@/infrastructure/reference-data/http-benchmark-repository'
import { ReleaseBenchmarkRepository } from '@/infrastructure/reference-data/release-benchmark-snapshots'
import snapshotJson from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { createBundledGpuPriceRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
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

  it('발행 릴리스 스냅숏의 곡선을 선택한 형식 5 시나리오도 서버 결과와 브라우저 JSON 문서가 같다(2C 5-7)', async () => {
    // Arrange: 번들 스냅숏의 곡선을 발행 개정으로 가진 공개 릴리스 1개를 가짜 읽기로 제공한다.
    const releaseId = 'pub-20260930-0123456789ab'
    const curves: ThroughputRevision[] = snapshotJson.curves.map((curve, index) => {
      const { id, points, dominatedCount, reducedCount, ...key } = curve as typeof curve & {
        image?: string
        runUrl?: string
      }
      const { image, runUrl, ...groupKey } = key as typeof key & { image?: string; runUrl?: string }
      return {
        ...(groupKey as Omit<ThroughputRevision, 'id'>),
        benchmarkType: groupKey.benchmarkType as 'fixed' | 'agentx',
        id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        scope: { kind: 'public' },
        logicalKey: `benchmark:${id}`,
        contentHash: 'a'.repeat(64),
        payloadVersion: 1,
        curveId: id,
        metrics: {
          interactivity: 'mean_intvty',
          throughput: 'tput_per_gpu',
          unit: 'tokens_per_second_per_gpu',
        },
        selectionRule: 'pareto-frontier/max-64',
        points: (points as unknown as [string, string, number, string?][]).map(
          ([interactivity, throughput, concurrency, pointRun]) => ({
            interactivity,
            throughput,
            concurrency,
            ...(pointRun === undefined ? {} : { runUrl: pointRun }),
          }),
        ),
        sourceRowCount: points.length + dominatedCount + reducedCount,
        dominatedCount,
        reducedCount,
        ...(runUrl === undefined ? {} : { runUrl }),
        ...(image === undefined ? {} : { image }),
        evidenceIds: ['00000000-0000-4000-8000-000000000701'],
      }
    })
    const server = new ReleaseBenchmarkRepository({
      hasher,
      reader: {
        currentPublicReleaseId: async () => releaseId,
        listReleaseCurves: async (id) =>
          id === releaseId
            ? { items: curves, nextCursor: null, publishedAt: '2026-09-30T00:00:00.000Z' }
            : null,
        findReleaseCurve: async () => null,
        findPublishedCurve: async () => null,
      },
    })
    const snapshotId = `release-${releaseId}`
    // 브라우저는 같은 스냅숏을 K4 응답으로 받는다.
    const browserBenchmarks = new HttpBenchmarkRepository(
      async (path) => ({
        status: 200,
        body: await server.document(decodeURIComponent(path.split('/').at(-1)!)),
      }),
      {
        getCurrent: async () => ({
          priceReleaseId: workbookRelease.releaseId,
          benchmarkSnapshotId: snapshotId,
          gpuPriceCatalogId: 'gpu-prices-2026-09',
          modelPerformanceSnapshotId: 'epoch-2026-09-30',
        }),
      },
    )
    const candidates = createBundledCandidateRepository()
    const bundledReference = new JsonReferenceDataRepository(
      [workbookRelease],
      workbookRelease.releaseId,
    )
    const base = PARITY_SCENARIOS[0]![1]
    const input = valueOrThrow(
      await new ApplyHardwareOption({
        referenceData: bundledReference,
        hasher,
        benchmarks: browserBenchmarks,
        candidates,
        prices: createBundledGpuPriceRepository(),
      }).execute(
        {
          ...base,
          schemaVersion: 5,
          references: {
            publicReleaseId: base.releaseId,
            contractReleaseId: null,
            contractPolicy: 'public_only',
            valuationDate: '2026-09-30',
            exchangeRateRevisionId: null,
            throughputSelections: [],
          },
        },
        { hardwareId: 'b200', settings: { workloadId: 'research' } },
      ),
    ).scenario

    // Act
    const run = await new CalculateRevision({
      referenceData,
      catalogMetadata: metadata,
      hasher,
      timer: { nowMs: () => 0 },
      benchmarks: server,
      candidates,
    }).execute({
      id: '00000000-0000-4000-8000-000000000703',
      organizationId: '00000000-0000-4000-8000-000000000201',
      revisionId: '00000000-0000-4000-8000-000000000603',
      input,
      requestedBy: '00000000-0000-4000-8000-000000000101',
      requestId: 'request-golden-release-snapshot',
      createdAt: new Date('2026-09-30T00:00:00.000Z'),
    })
    const exported = valueOrThrow(
      await new ExportResultJson({
        referenceData: bundledReference,
        hasher,
        exporter: new JsonResultExporter(),
        benchmarks: browserBenchmarks,
        candidates,
      }).execute(input),
    )
    const browserDocument = JSON.parse(exported.content)

    // Assert
    expect(input.hardwareOptions![0]!.snapshotId).toBe(snapshotId)
    expect(input.references?.throughputSelections).toHaveLength(1)
    expect(run.status).toBe('completed')
    expect(run.resultDocument).toEqual(browserDocument)
    expect(run.resultHash).toBe(await resultHashOf(browserDocument, hasher))
  })
})
