import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { DbPublishedPriceReader } from '@/infrastructure/db/repositories/published-price-reader'
import { DbPublishedBenchmarkReader } from '@/infrastructure/db/repositories/published-benchmark-reader'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createBenchmarkRoutes } from '@/infrastructure/http/routes/benchmarks-api'
import { createCurrentCatalogRoute } from '@/infrastructure/http/routes/catalog'
import { gpuRentalRow } from '@/infrastructure/ingestion/gpu/gpu-rows'
import { ReleaseBenchmarkRepository } from '@/infrastructure/reference-data/release-benchmark-snapshots'
import { ReleaseGpuPriceCatalogs } from '@/infrastructure/reference-data/release-gpu-price-catalogs'
import { callRoute } from '../../support/http'
import {
  createThroughputFixture,
  THROUGHPUT_BASE_RELEASE,
  type ThroughputFixture,
} from '../../support/throughput-fixture'

const ORIGIN = 'http://localhost:3000'

describe('GPU 시간 가격의 발행과 GPU 가격 목록(2D 7-3)', () => {
  let fixture: ThroughputFixture
  let gpuCandidateId: string

  beforeEach(async () => {
    fixture = await createThroughputFixture()
    const client = fixture.database.client
    const origin = (
      await client.query<{ source_id: string; run_id: string; evidence_id: string }>(
        `select source_id, run_id, evidence_id from staged_records where kind='price' limit 1`,
      )
    ).rows[0]!
    const candidate = normalizePriceRow({
      rowNumber: 1,
      ...gpuRentalRow({
        provider: 'AWS',
        channel: 'aws_ec2',
        hardwareId: 'h100',
        product: 'p5.48xlarge',
        rate: '48',
        term: 'on_demand',
        gpusPerUnit: '8',
        region: 'us-east-1',
        sourceRef: 'https://example.com/aws',
        location: 'p5.48xlarge',
      }),
    })
    expect(candidate.issues.filter(({ severity }) => severity === 'blocking')).toEqual([])
    gpuCandidateId = randomUUID()
    await client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,
         payload,issues,row_location)
       values ($1,$2,$3,$4,'public','price',$5,$6,$7,$8,'p5.48xlarge')`,
      [
        gpuCandidateId,
        origin.source_id,
        origin.run_id,
        origin.evidence_id,
        candidate.logicalKey,
        'c'.repeat(64),
        JSON.stringify(candidate.payload),
        JSON.stringify(candidate.issues),
      ],
    )
  })
  afterEach(async () => fixture.database.close())

  it('발행한 gpu_hour 가격을 읽어 GPU 가격 목록을 만들고, 현재 자료(A2)와 K5가 릴리스 목록을 제공한다', async () => {
    // Arrange
    const { result } = await fixture.publish(THROUGHPUT_BASE_RELEASE, [
      { kind: 'candidate', candidateId: gpuCandidateId },
      fixture.candidateInput(0),
    ])
    const catalogId = `gpu-prices-release-${result.releaseId}`
    const reader = new DbPublishedPriceReader(fixture.database.db)
    const container = createServerContainer(
      { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' },
      { database: fixture.database.db, log: () => undefined },
    )
    const benchmarks = new DbPublishedBenchmarkReader(fixture.database.db)
    const routes = createBenchmarkRoutes({
      routes: container.routes,
      reader: benchmarks,
      snapshots: new ReleaseBenchmarkRepository({ reader: benchmarks, hasher: new Sha256Hasher() }),
      gpuPrices: new ReleaseGpuPriceCatalogs({ reader }),
    })

    // Act
    const release = await reader.releasePrices(result.releaseId, ['gpu_hour'])
    const base = await reader.releasePrices(THROUGHPUT_BASE_RELEASE, ['gpu_hour'])
    const current = await callRoute(
      createCurrentCatalogRoute(container),
      new Request(`${ORIGIN}/api/catalog/current`),
    )
    const k5 = await callRoute(routes.K5, new Request(`${ORIGIN}/api/gpu-prices/${catalogId}`), {
      catalogId,
    })
    const bundled = await callRoute(routes.K5, new Request(`${ORIGIN}/api/gpu-prices/x`), {
      catalogId: 'gpu-prices-2026-10',
    })
    const malformed = await callRoute(routes.K5, new Request(`${ORIGIN}/api/gpu-prices/x`), {
      catalogId: 'Gpu/../x',
    })

    // Assert
    expect(
      release?.prices.map(({ provider, rate, conditions }) => [provider, rate, conditions]),
    ).toEqual([['AWS', '48', { billingPeriod: 'hour', gpusPerUnit: 8 }]])
    expect(base?.prices).toEqual([])
    expect(await reader.releasePrices('pub-unknown', ['gpu_hour'])).toBeNull()
    expect(current.body).toMatchObject({ data: { gpuPriceCatalogId: catalogId } })
    expect(k5.status).toBe(200)
    expect(k5.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(k5.body).toMatchObject({
      catalogId,
      entries: expect.arrayContaining([
        expect.objectContaining({ id: 'aws-h100-on-demand', hourlyPerGpu: '6', vendorType: 'csp' }),
      ]),
    })
    expect(bundled.status).toBe(404)
    expect(malformed.status).toBe(404)
  })
})
