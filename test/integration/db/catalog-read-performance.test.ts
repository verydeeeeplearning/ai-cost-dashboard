import { writeFileSync, mkdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'

describe('공개 불변 릴리스의 대표·최대 크기 읽기 성능', () => {
  let database: TestDatabase | undefined
  afterEach(async () => {
    await database?.close()
  })
  it('대표 원문과 1MiB에 가까운 원문을 20회씩 읽어 warm P95 2초 기준을 확인한다', async () => {
    database = await createTestDatabase()
    const loader = new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    })
    const maximum = { ...release, releaseId: 'maximum-size-release', sourceNote: '' }
    maximum.sourceNote = 'm'.repeat(
      1024 * 1024 - new TextEncoder().encode(canonicalJson(maximum)).byteLength - 32,
    )
    const results = []
    for (const document of [release, maximum]) {
      valueOrThrow(
        await loader.execute({
          releaseDocument: document,
          catalogDocument: { ...catalog, releaseId: document.releaseId },
          isDefault: true,
        }),
      )
      const repository = new DbCatalogPublicationRepository(database.db)
      const coldStart = performance.now()
      const cold = await repository.readData(document.releaseId)
      const coldMs = performance.now() - coldStart
      const times = []
      for (let index = 0; index < 20; index++) {
        const started = performance.now()
        const data = await repository.readData(document.releaseId)
        times.push(performance.now() - started)
        expect(data).toBe(cold)
      }
      const bytes = new TextEncoder().encode(canonicalJson(document)).byteLength
      const p95Ms = times.toSorted((a, b) => a - b)[18]!
      expect(bytes).toBeLessThanOrEqual(1024 * 1024)
      expect(p95Ms).toBeLessThanOrEqual(2000)
      results.push({
        releaseId: document.releaseId,
        bytes,
        coldMs,
        warmP95Ms: p95Ms,
        samples: times,
      })
    }
    mkdirSync('.omc/reviews', { recursive: true })
    writeFileSync(
      '.omc/reviews/phase2c-1-performance.json',
      JSON.stringify(
        {
          note: '최대 원문은 sourceNote를 채워 1MiB 근처로 만든다. 1,000항목의 검증·영향은 단계 2에서 측정한다.',
          results,
        },
        null,
        2,
      ),
    )
  })
})
