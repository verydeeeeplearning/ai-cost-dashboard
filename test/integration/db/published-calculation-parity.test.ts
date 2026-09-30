import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ReadReleaseData } from '@/application/platform/catalog/read-release-data'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { toScenarioOverview } from '@/application/use-cases/calculate-scenario'
import { HttpReferenceData } from '@/infrastructure/reference-data/http-reference-data'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  createPublicationFixture,
  WORKBOOK_RELEASE,
  type PublicationFixture,
} from '../../support/reference-selection-fixture'
import { PARITY_SCENARIOS } from '../../support/scenarios'

const hasher = new Sha256Hasher()
const noHardware = {
  benchmarks: { get: async () => null } as never,
  candidates: { get: async () => null } as never,
}

describe('발행 가격의 DB 계산과 HTTP 계산의 동일성(3-2)', () => {
  let publication: PublicationFixture
  let p1: string

  beforeAll(async () => {
    publication = await createPublicationFixture()
    p1 = await publication.publish({
      scope: { kind: 'public' },
      baseReleaseId: WORKBOOK_RELEASE,
      expectedCurrentReleaseId: WORKBOOK_RELEASE,
    })
  }, 120_000)
  afterAll(async () => publication.fixture.database.close())

  /** P2 처리와 같은 유스케이스로 응답을 만들고, JSON 왕복으로 네트워크 전송을 재현한다. */
  function httpRepository() {
    const reader = new ReadReleaseData(
      new DbCatalogPublicationRepository(publication.fixture.database.db),
      { kind: 'public' },
    )
    const calls: string[] = []
    const repository = new HttpReferenceData({
      hasher,
      fetchJson: async (path) => {
        calls.push(path)
        const match = /^\/api\/catalog\/releases\/([^/]+)\/data$/.exec(path)
        if (match === null) return { status: 404, body: {} }
        try {
          const body = await reader.execute(decodeURIComponent(match[1]!))
          return { status: 200, body: JSON.parse(JSON.stringify(body)) }
        } catch {
          return { status: 404, body: {} }
        }
      },
    })
    return { calls, repository }
  }
  const calculate = async (
    input: ScenarioInput,
    referenceData: HttpReferenceData | DbReferenceDataRepository,
  ) => {
    const prepared = await prepareScenario(input, { referenceData, hasher, ...noHardware })
    return { key: prepared.record.runId, overview: canonicalJson(toScenarioOverview(prepared)) }
  }

  it.each([
    ['번들 호환 버전', () => WORKBOOK_RELEASE],
    ['발행한 공개 버전', () => p1],
  ])('%s을 같은 ID·해시·가격으로 계산하면 DB와 HTTP의 계산 키와 결과가 같다', async (_, id) => {
    // Arrange
    const input = { ...PARITY_SCENARIOS[0]![1], releaseId: id() }
    const { calls, repository } = httpRepository()

    // Act
    const viaDb = await calculate(
      input,
      new DbReferenceDataRepository(publication.fixture.database.db),
    )
    const viaHttp = await calculate(input, repository)

    // Assert
    expect(viaHttp).toEqual(viaDb)
    expect(calls).toEqual([`/api/catalog/releases/${id()}/data`])
  })
})
