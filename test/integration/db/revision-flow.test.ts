import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { CreateProject } from '@/application/platform/use-cases/projects/create-project'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { GetRevision } from '@/application/platform/use-cases/scenarios/get-revision'
import { ArchiveScenario } from '@/application/platform/use-cases/scenarios/archive-scenario'
import { ForkScenario } from '@/application/platform/use-cases/scenarios/fork-scenario'
import type { RequestContext } from '@/application/platform/request-context'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from '../../support/platform-db'
import { PARITY_SCENARIOS } from '../../support/scenarios'

describe('개정본 저장의 실제 DB 흐름', () => {
  let database: TestDatabase
  const hasher = new Sha256Hasher()
  const ids = { next: randomUUID }
  const input = PARITY_SCENARIOS[0]![1]
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    },
    now: new Date('2026-09-28T00:00:00.000Z'),
    requestId: 'revision-flow',
  }

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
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
  })
  afterEach(async () => database.close())

  async function setup() {
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    const writer = new RevisionWriter({
      parser: new ScenarioInputParserAdapter(),
      hasher,
      ids,
      timer: { nowMs: () => 0 },
    })
    const project = await new CreateProject({ unitOfWork, ids }).execute(context, {
      organizationId: ORG_ID,
      name: '도입 계획',
      defaultCurrency: 'USD',
    })
    const first = await new CreateScenario({ unitOfWork, ids, writer }).execute(
      context,
      project.id,
      { name: '검토안', input },
    )
    return { unitOfWork, writer, project, first, save: new SaveRevision({ unitOfWork, writer }) }
  }

  it('같은 개정본을 기준으로 한 저장 2개 중 두 번째는 충돌이고, 개정본은 1개 증가한다', async () => {
    const f = await setup()
    const next = {
      ...input,
      periods: input.periods.map((period, index) =>
        index === 0 ? { ...period, employees: String(Number(period.employees) + 1) } : period,
      ),
    }
    const results = await Promise.allSettled([
      f.save.execute(context, f.first.scenario.id, {
        expectedRevisionId: f.first.revision.id,
        input: next,
      }),
      f.save.execute(context, f.first.scenario.id, {
        expectedRevisionId: f.first.revision.id,
        input: next,
      }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((result) => result.status === 'rejected')
    expect(rejected?.status === 'rejected' ? rejected.reason : null).toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    const count = await database.client.query<{ count: number }>(
      'select count(*)::integer as count from scenario_revisions',
    )
    expect(count.rows[0]!.count).toBe(2)
  })

  it('복제한 시나리오를 수정해도 원본 입력과 결과 해시는 같다', async () => {
    const f = await setup()
    const original = await new GetRevision(f.unitOfWork).execute(context, f.first.revision.id)
    const copied = await new ForkScenario({
      unitOfWork: f.unitOfWork,
      ids,
      writer: f.writer,
    }).execute(context, { sourceRevisionId: f.first.revision.id, purpose: 'copy', name: '복제안' })
    await f.save.execute(context, copied.scenario.id, {
      expectedRevisionId: copied.revision.id,
      input: {
        ...input,
        periods: input.periods.map((period) => ({
          ...period,
          employees: String(Number(period.employees) + 10),
        })),
      },
    })
    expect(await new GetRevision(f.unitOfWork).execute(context, f.first.revision.id)).toEqual(
      original,
    )
    const runs = await database.client.query<{ result_hash: string }>(
      'select result_hash from calculation_runs where revision_id = $1',
      [f.first.revision.id],
    )
    expect(runs.rows[0]!.result_hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('보관한 시나리오의 개정본과 계산 실행은 조회할 수 있다', async () => {
    const f = await setup()
    await new ArchiveScenario(f.unitOfWork).execute(context, f.first.scenario.id)
    expect(await new GetRevision(f.unitOfWork).execute(context, f.first.revision.id)).toMatchObject(
      { scenario: { status: 'archived' }, runs: [expect.objectContaining({ id: f.first.run.id })] },
    )
  })
})
