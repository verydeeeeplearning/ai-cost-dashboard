import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ExportResultJson } from '@/application/use-cases/export-result-json'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { PARITY_SCENARIOS } from '../../support/scenarios'

describe('JSON 저장소와 DB 저장소의 계산 동일성', () => {
  let database: TestDatabase
  let dbRepository: DbReferenceDataRepository
  const jsonRepository = new JsonReferenceDataRepository(
    [workbookRelease],
    workbookRelease.releaseId,
  )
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
    dbRepository = new DbReferenceDataRepository(database.db)
  })

  afterAll(async () => {
    await database.close()
  })

  it.each([
    ...PARITY_SCENARIOS,
    [
      '채택 문맥 축소',
      {
        ...PARITY_SCENARIOS[0]![1],
        schemaVersion: 6 as const,
        adoptedImprovements: {
          contextReduction: { enabled: true, workloadIds: ['productivity'], reduction: '0.2' },
        },
      },
    ] as const,
  ])('%s 시나리오의 계산 키, JSON 결과 문서, 결과 해시가 같다', async (_name, input) => {
    const jsonDependencies = { referenceData: jsonRepository, hasher }
    const dbDependencies = { referenceData: dbRepository, hasher }
    const [jsonOverview, dbOverview, jsonFile, dbFile] = await Promise.all([
      new CalculateScenario(jsonDependencies).execute(input),
      new CalculateScenario(dbDependencies).execute(input),
      new ExportResultJson({ ...jsonDependencies, exporter: new JsonResultExporter() }).execute(
        input,
      ),
      new ExportResultJson({ ...dbDependencies, exporter: new JsonResultExporter() }).execute(
        input,
      ),
    ])
    const jsonCalculation = valueOrThrow(jsonOverview)
    const dbCalculation = valueOrThrow(dbOverview)
    const jsonDocument = valueOrThrow(jsonFile).content
    const dbDocument = valueOrThrow(dbFile).content

    expect(dbCalculation.record.runId).toBe(jsonCalculation.record.runId)
    expect(JSON.parse(dbDocument)).toEqual(JSON.parse(jsonDocument))
    expect(await hasher.sha256Hex(dbDocument)).toBe(await hasher.sha256Hex(jsonDocument))
  })
})
