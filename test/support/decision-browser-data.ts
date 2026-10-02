import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { parseModelPerformanceSnapshot } from '@/infrastructure/reference-data/json-model-performance-repository'
import { priceRevisionInput } from './price-revision'
import workbook from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'

const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const BROWSER_MODEL_ID = 'browser-api-alpha'
export const BROWSER_MODEL_REVISION = '11111111-1111-4111-8111-111111111111'
const optionId = 'browser-api-source'
const aliasId = '22222222-2222-4222-8222-222222222222'
const sourceId = '33333333-3333-4333-8333-333333333333'
export const BROWSER_GROQ_INPUT_PRICE = '44444444-4444-4444-8444-000000000003'

/** 원문 파일을 바꾸지 않고 발행 HTTP 경계와 실제 브라우저 계산을 함께 검증한다. */
export async function decisionBrowserData() {
  const releaseId = 'browser-decision-release'
  const revisions = [
    ['native-input', 'Native', 'input_token', '1'],
    ['native-output', 'Native', 'output_token', '2'],
    ['groq-input', 'Groq', 'input_token', '0.05'],
    ['groq-output', 'Groq', 'output_token', '0.2'],
  ].map(([id, provider, dimension, rate], index) =>
    priceRevisionInput({
      id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, '0')}`,
      logicalKey: id!,
      provider: provider!,
      dimension: dimension as 'input_token' | 'output_token',
      rate: rate!,
      modelId: BROWSER_MODEL_ID,
      optionId,
      unitQuantity: '1000000',
    }),
  )
  const template = workbook.deploymentOptions.find((row) => row.kind === 'api')!
  const releaseDocument = {
    ...workbook,
    schemaVersion: 3,
    releaseId,
    title: '브라우저 의사결정 검증 자료',
    deploymentOptions: [
      ...workbook.deploymentOptions,
      {
        ...template,
        id: optionId,
        name: 'Browser Alpha API',
        model: 'Browser Alpha',
        qualityTier: 'balanced',
        pricing: {
          inputPerMillion: '1',
          outputPerMillion: '2',
          sourceRef: 'https://example.test/prices',
        },
        priceSelection: {
          query: {
            scope: { kind: 'public' },
            modelId: BROWSER_MODEL_ID,
            optionId,
            provider: 'Native',
            channel: 'native_api',
            region: null,
            valuationDate: '2026-10-02',
          },
          revisions,
        },
      },
    ],
    publication: {
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      referenceRevisionIds: [BROWSER_MODEL_REVISION, ...revisions.map((row) => row.id)],
    },
  }
  parseReferenceRelease(releaseDocument)
  const modelCatalogDocument = {
    ...catalog,
    schemaVersion: 3,
    releaseId,
    models: [
      ...catalog.models,
      {
        id: BROWSER_MODEL_ID,
        name: 'Browser Alpha',
        company: 'Fixture',
        weights: 'open',
        qualityTier: 'balanced',
        sourceRef: 'https://example.test/model',
      },
    ],
    priceRecords: catalog.priceRecords.map((row) => ({
      ...row,
      recordPurpose: 'historical',
      priceRevisionId: null,
    })),
  }
  const manifest = { schemaVersion: 2, modelRevisionIds: [BROWSER_MODEL_REVISION] }
  const modelRevisions = [{ modelId: BROWSER_MODEL_ID, modelRevisionId: BROWSER_MODEL_REVISION }]
  const modelAliases: unknown[] = []
  const data = {
    releaseId,
    scope: { kind: 'public' },
    releaseDocument,
    modelCatalogDocument,
    manifest,
    modelRevisions,
    modelAliases,
    contentHashes: {
      release: hash(releaseDocument),
      catalog: hash(modelCatalogDocument),
      manifest: hash(manifest),
      modelRevisions: hash(modelRevisions),
      modelAliases: hash(modelAliases),
    },
  }
  const document = {
    schemaVersion: 2,
    snapshotId: '',
    contentHash: '',
    source: {
      name: 'Epoch AI',
      title: '브라우저 검증 성능 자료',
      url: 'https://example.test/performance',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: '합성 성능 자료',
      key: 'epoch',
      sourceId,
      scope: { kind: 'public' },
      parserVersion: 'epoch-model-performance/2',
      rawHash: hash({}),
      retrievedAt: '2026-10-02',
      request: {
        url: 'https://example.test/performance',
        status: 200,
        bytes: 2,
        retrievedAt: '2026-10-02T00:00:00Z',
        sha256: hash({}),
        rows: { eci: 1, benchmarks: 0 },
      },
    },
    metrics: [{ id: 'eci', name: 'ECI', kind: 'index' }],
    models: [
      {
        subject: { kind: 'catalog', catalogModelId: BROWSER_MODEL_ID },
        sourceModel: 'Browser Alpha',
        organization: 'Fixture',
        accessibility: 'Open weights',
        releaseDate: '2026-10-01',
        modelRevisionId: BROWSER_MODEL_REVISION,
        modelAliasId: aliasId,
        providerModelId: 'Browser Alpha',
        channel: 'epoch',
        region: null,
        scores: [{ metric: 'eci', value: '140', low: '138', high: '142', conditions: {} }],
      },
    ],
    excluded: [],
    sourceExclusions: [],
  }
  const contentHash = hash(modelPerformanceContentOf(document))
  const snapshot = { ...document, contentHash, snapshotId: `mperf-epoch-${contentHash}` }
  await parseModelPerformanceSnapshot(snapshot.snapshotId, snapshot)
  return {
    data,
    releaseId,
    snapshot,
    current: {
      releaseId,
      data: {
        priceReleaseId: releaseId,
        benchmarkSnapshotId: 'inferencex-2026-09-29',
        gpuPriceCatalogId: 'gpu-prices-2026-10',
        modelPerformanceSnapshotId: snapshot.snapshotId,
      },
    },
  }
}
