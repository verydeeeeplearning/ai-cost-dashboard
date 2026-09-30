import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ReferenceSelectionInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type { RequestContext } from '@/application/platform/request-context'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { CreateProject } from '@/application/platform/use-cases/projects/create-project'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { ForkWithNewPrices } from '@/application/platform/use-cases/scenarios/fork-with-new-prices'
import { resolveCalculationReferences } from '@/application/platform/calculation/resolve-calculation-references'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { CHANGE_SET_CSV, changeSetContext } from '../../../support/change-set-fixture'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  createPublicationFixture,
  ORGANIZATION_SCOPE,
  WORKBOOK_RELEASE,
  type PublicationFixture,
} from '../../../support/reference-selection-fixture'
import { PARITY_SCENARIOS } from '../../../support/scenarios'

const BASE_INPUT = PARITY_SCENARIOS[0]![1]
const base = changeSetContext()
/** 가격 게시자는 두 조직의 관리자다. 다른 조직의 프로젝트에서 계약을 선택하는 경우를 시험한다. */
const context: RequestContext = {
  ...base,
  actor: {
    ...(base.actor as Extract<RequestContext['actor'], { kind: 'user' }>),
    memberships: [
      { organizationId: ORG_ID, roles: ['admin'] },
      { organizationId: SECOND_ORG_ID, roles: ['admin'] },
    ],
  },
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: readonly { path: string; code: string }[] }
    return error.fieldErrors?.[0] ? `${error.code}:${error.fieldErrors[0].code}` : error.code
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('참조 선택의 서버 해석과 고정(UC04)', () => {
  let publication: PublicationFixture
  let p1: string
  let p2: string
  let c1: string
  let unitOfWork: DrizzleUnitOfWork
  let writer: RevisionWriter
  const projects = new Map<string, string>()

  const format5 = (selection: Partial<ReferenceSelectionInput>): ScenarioInput => {
    const references: ReferenceSelectionInput = {
      publicReleaseId: p1,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-09-30',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      ...selection,
    }
    return {
      ...BASE_INPUT,
      schemaVersion: 5,
      releaseId: references.contractReleaseId ?? references.publicReleaseId,
      references,
    }
  }
  async function projectOf(organizationId: string) {
    const existing = projects.get(organizationId)
    if (existing !== undefined) return existing
    const project = await new CreateProject({ unitOfWork, ids: { next: randomUUID } }).execute(
      context,
      { organizationId, name: `참조 ${organizationId.slice(-3)}`, defaultCurrency: 'USD' },
    )
    projects.set(organizationId, project.id)
    return project.id
  }
  const create = async (input: ScenarioInput, organizationId = ORG_ID) =>
    new CreateScenario({ unitOfWork, ids: { next: randomUUID }, writer }).execute(
      context,
      await projectOf(organizationId),
      { name: `견적 ${randomUUID().slice(0, 8)}`, input },
    )
  const runOf = async (revisionId: string) =>
    (
      await publication.fixture.database.client.query<{
        status: string
        catalog_release_id: string
        manifest: {
          catalogReleaseId: string
          publicReleaseId: string
          contractReleaseId: string | null
          exchangeRateRevisionId: string | null
        }
      }>('select status, catalog_release_id, manifest from calculation_runs where revision_id=$1', [
        revisionId,
      ])
    ).rows[0]!

  beforeAll(async () => {
    publication = await createPublicationFixture()
    p1 = await publication.publish({
      scope: { kind: 'public' },
      baseReleaseId: WORKBOOK_RELEASE,
      expectedCurrentReleaseId: WORKBOOK_RELEASE,
    })
    c1 = await publication.publish({
      scope: ORGANIZATION_SCOPE,
      baseReleaseId: p1,
      expectedCurrentReleaseId: null,
    })
    p2 = await publication.publish({
      scope: { kind: 'public' },
      csv: CHANGE_SET_CSV.replace('2.50', '2.40'),
      baseReleaseId: p1,
      expectedCurrentReleaseId: p1,
    })
    unitOfWork = new DrizzleUnitOfWork(publication.fixture.database.db)
    writer = new RevisionWriter({
      parser: new ScenarioInputParserAdapter(),
      hasher: new Sha256Hasher(),
      ids: { next: randomUUID },
      timer: { nowMs: () => 0 },
    })
  }, 120_000)
  afterAll(async () => publication.fixture.database.close())

  it('공개 전용 선택은 공개 버전으로 계산하고, manifest에 공개 버전과 빈 계약을 기록한다', async () => {
    // Act
    const saved = await create(format5({}))

    // Assert
    expect(saved.revision.referenceReleaseId).toBe(p1)
    expect(await runOf(saved.revision.id)).toMatchObject({
      status: 'completed',
      catalog_release_id: p1,
      manifest: { catalogReleaseId: p1, publicReleaseId: p1, contractReleaseId: null },
    })
  })

  it('저장한 공개 ECB 환율 개정을 선택하면 manifest에 개정 ID를 고정하고, 값이 다르면 FX_SELECTION_MISMATCH로 거부한다(2C 6-2)', async () => {
    // Arrange
    const fxId = randomUUID()
    await publication.fixture.database.client.query(
      `insert into reference_revisions
         (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by_source)
       values ($1,'public',null,'public','fx','fx:USD:KRW',1,$2::jsonb,$3,'catalog_cron')`,
      [
        fxId,
        JSON.stringify({
          from: 'USD',
          to: 'KRW',
          rate: '1355.4',
          asOf: '2026-09-30',
          provider: 'ECB',
        }),
        'f'.repeat(64),
      ],
    )
    const selected = (rate: string) => ({
      ...format5({
        exchangeRateRevisionId: fxId,
        exchangeRate: { rate, asOf: '2026-09-30', provider: 'ECB' },
      }),
      displayCurrency: 'KRW',
    })

    // Act
    const saved = await create(selected('1355.40'))
    const mismatch = await codeOf(create(selected('1400')))

    // Assert
    expect(saved.revision.input).toMatchObject({
      references: { exchangeRateRevisionId: fxId, exchangeRate: { rate: '1355.4' } },
    })
    expect(await runOf(saved.revision.id)).toMatchObject({
      status: 'completed',
      manifest: { exchangeRateRevisionId: fxId },
    })
    expect(mismatch).toBe('VALIDATION_FAILED:FX_SELECTION_MISMATCH')
  })

  it('P1 기반 계약 C1을 선택하면 계약 버전을 계산 스냅숏으로, P1을 공개 기반 버전으로 해석하고 조직 범위로 읽는다', async () => {
    // Act: 계약 문서는 공개 형식으로 컴파일한 시험 문서이므로, 저장 전 단계의 참조 해석 결과를 확인한다
    const resolved = await unitOfWork.run((tx) =>
      resolveCalculationReferences(
        {
          input: format5({ contractReleaseId: c1, contractPolicy: 'contract_then_public' }),
          organizationId: ORG_ID,
          actorUserId: USER_ID,
          keptReleaseId: null,
        },
        tx.releaseReferences!,
      ),
    )

    // Assert
    expect(resolved).toEqual({
      catalogReleaseId: c1,
      publicReleaseId: p1,
      contractReleaseId: c1,
      exchangeRateRevisionId: null,
      readContext: { kind: 'organization', organizationId: ORG_ID, actorUserId: USER_ID },
    })
  })

  it('계약의 기반 공개 버전과 선택한 공개 버전이 다르면 CONTRACT_BASE_MISMATCH이고, 가격을 섞지 않는다', async () => {
    expect(
      await codeOf(
        create(
          format5({
            publicReleaseId: p2,
            contractReleaseId: c1,
            contractPolicy: 'contract_then_public',
          }),
        ),
      ),
    ).toBe('CONTRACT_BASE_MISMATCH')
  })

  it('선택한 정책이 발행한 계약 정책과 다르면 거부한다', async () => {
    expect(
      await codeOf(create(format5({ contractReleaseId: c1, contractPolicy: 'contract_required' }))),
    ).toBe('VALIDATION_FAILED:CONTRACT_POLICY_MISMATCH')
  })

  it('다른 조직의 프로젝트는 조직 계약을 선택할 수 없고, 계약의 존재를 알리지 않는다', async () => {
    expect(
      await codeOf(
        create(
          format5({ contractReleaseId: c1, contractPolicy: 'contract_then_public' }),
          SECOND_ORG_ID,
        ),
      ),
    ).toBe('RELEASE_NOT_FOUND')
  })

  it('계약 버전을 공개 버전 칸에 넣거나, 없는 버전을 선택하면 RELEASE_NOT_FOUND다', async () => {
    expect(await codeOf(create(format5({ publicReleaseId: c1 })))).toBe('RELEASE_NOT_FOUND')
    expect(await codeOf(create(format5({ publicReleaseId: 'pub-20990101-missing' })))).toBe(
      'RELEASE_NOT_FOUND',
    )
  })

  it('가격 갱신 복제는 공개 가격 ID만 바꿔 새 버전으로 계산하고, 비교 종류는 price_refresh다(3-4)', async () => {
    // Arrange
    const source = await create(format5({}))
    const forkWithNewPrices = new ForkWithNewPrices({
      unitOfWork,
      ids: { next: randomUUID },
      writer,
      hasher: new Sha256Hasher(),
      timer: { nowMs: () => 0 },
    })

    // Act
    const result = await forkWithNewPrices.execute(context, {
      sourceRevisionId: source.revision.id,
      name: '새 가격 반영',
      publicReleaseId: p2,
    })

    // Assert
    expect(result.revision.referenceReleaseId).toBe(p2)
    expect(await runOf(result.revision.id)).toMatchObject({
      status: 'completed',
      manifest: { publicReleaseId: p2, contractReleaseId: null },
    })
    expect(result.comparison).toMatchObject({
      kind: 'price_refresh',
      dimensions: ['price'],
      sourceRunId: source.run.id,
      engineBaselineRunId: null,
      issues: [],
    })
  })

  it('철회한 버전은 새 선택으로 저장할 수 없고, 이미 그 버전을 쓰는 견적은 같은 버전으로 개정할 수 있다', async () => {
    // Arrange: P2를 선택한 견적을 먼저 저장한 뒤 P2를 철회한다
    const existing = await create(format5({ publicReleaseId: p2 }))
    await new WithdrawCatalogRelease(publication.fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      releaseId: p2,
      replacementReleaseId: p1,
      reason: '가격 오류를 확인했다.',
    })

    // Act
    const fresh = await codeOf(create(format5({ publicReleaseId: p2 })))
    const revised = await new SaveRevision({ unitOfWork, writer }).execute(
      context,
      existing.scenario.id,
      {
        expectedRevisionId: existing.revision.id,
        input: format5({ publicReleaseId: p2 }),
        note: '같은 버전으로 메모만 수정했다.',
      },
    )

    // Assert
    expect(fresh).toBe('RELEASE_WITHDRAWN')
    expect(revised.revision.referenceReleaseId).toBe(p2)
  })
})
