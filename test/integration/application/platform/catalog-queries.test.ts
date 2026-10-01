import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { IngestionQueries } from '@/application/platform/use-cases/catalog/ingestion-queries'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CatalogQueries } from '@/application/platform/use-cases/publication/catalog-queries'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  changeSetContext,
  createChangeSetFixture,
  EDITOR,
  PUBLISHER,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import { ORG_ID, SECOND_USER_ID } from '../../../support/platform-db'

const PUBLIC = { kind: 'public' } as const
const ORG = { kind: 'organization', organizationId: ORG_ID } as const
const OUTSIDER: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [],
  platformRoles: [],
}
const ANONYMOUS = { kind: 'anonymous' } as Actor
const cursorOf = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (cause) {
    return (cause as { code: string }).code
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('가격 관리 조회(P4·P6·P19)', () => {
  let fixture: ChangeSetFixture
  let created: readonly ChangeSetDto[]
  let queries: CatalogQueries

  // 변경 세트 51개를 한 번만 만들고, 모든 시험이 읽기만 수행한다.
  beforeAll(async () => {
    fixture = await createChangeSetFixture()
    await fixture.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
      [PUBLISHER.userId],
    )
    const create = new CreateChangeSet(fixture.deps())
    const items: ChangeSetDto[] = []
    for (let index = 0; index < 51; index += 1)
      items.push(
        await create.execute(changeSetContext(), {
          scope: PUBLIC,
          baseReleaseId: '2026-06-workbook',
          note: `변경 ${index}`,
          changes: [fixture.candidateInput(0)],
        }),
      )
    created = items
    queries = new CatalogQueries(fixture.deps().unitOfWork)
  })
  afterAll(async () => fixture.database.close())

  it('변경 세트 목록을 50개씩 나누고, 다음 쪽 커서로 나머지를 읽는다', async () => {
    // Act
    const first = await queries.listChangeSets(changeSetContext(), { scope: PUBLIC })
    const second = await queries.listChangeSets(changeSetContext(), {
      scope: PUBLIC,
      cursor: first.nextCursor!,
    })

    // Assert
    expect(first.items).toHaveLength(50)
    expect(first.nextCursor).not.toBeNull()
    expect(second.items).toHaveLength(1)
    expect(second.nextCursor).toBeNull()
    const ids = new Set([...first.items, ...second.items].map((item) => item.id))
    expect(ids).toEqual(new Set(created.map((item) => item.id)))
    expect(first.items[0]).toMatchObject({
      status: 'draft',
      revisionNumber: 1,
      changeCount: 1,
      validated: false,
      blockingCount: null,
    })
  })

  it('상태 조건으로 목록을 거르고, 조직 범위는 계약 관리 권한이 있는 구성원에게 빈 목록을 반환한다', async () => {
    // Act
    const inReview = await queries.listChangeSets(changeSetContext(), {
      scope: PUBLIC,
      status: 'in_review',
    })
    const contract = await queries.listChangeSets(changeSetContext(), { scope: ORG })

    // Assert
    expect(inReview).toEqual({
      items: [],
      nextCursor: null,
      currentReleaseId: '2026-06-workbook',
    })
    // 조직 계약은 아직 발행한 버전이 없다.
    expect(contract).toEqual({ items: [], nextCursor: null, currentReleaseId: null })
  })

  it('형식이 틀린 커서는 VALIDATION_FAILED로 거부한다', async () => {
    // Act
    const codes = [
      await codeOf(queries.listChangeSets(changeSetContext(), { scope: PUBLIC, cursor: '%%' })),
      await codeOf(
        queries.listChangeSets(changeSetContext(), { scope: PUBLIC, cursor: cursorOf({}) }),
      ),
      await codeOf(
        queries.listChangeSets(changeSetContext(), { scope: PUBLIC, cursor: cursorOf([1, 2]) }),
      ),
      await codeOf(
        queries.readAudit(changeSetContext(), { scope: PUBLIC, cursor: cursorOf(['a', 'b']) }),
      ),
    ]

    // Assert
    expect(codes).toEqual([
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
    ])
  })

  it('공개 범위는 가격 편집 권한, 조직 범위는 구성원 여부를 확인한다', async () => {
    // Act
    const codes = [
      await codeOf(queries.listChangeSets(changeSetContext(EDITOR), { scope: PUBLIC })),
      await codeOf(queries.listChangeSets(changeSetContext(ANONYMOUS), { scope: PUBLIC })),
      await codeOf(queries.listChangeSets(changeSetContext(OUTSIDER), { scope: ORG })),
      await codeOf(queries.listChangeSets(changeSetContext(EDITOR), { scope: ORG })),
      await codeOf(queries.getChangeSet(changeSetContext(EDITOR), created[0]!.id)),
      await codeOf(queries.readAudit(changeSetContext(EDITOR), { scope: PUBLIC })),
    ]

    // Assert
    expect(codes).toEqual([
      'FORBIDDEN',
      'UNAUTHENTICATED',
      'NOT_FOUND',
      'FORBIDDEN',
      'NOT_FOUND',
      'FORBIDDEN',
    ])
  })

  it('변경 세트 상세는 현재 개정과 변경 목록, 작성자와 시각을 반환한다', async () => {
    // Act
    const detail = await queries.getChangeSet(changeSetContext(PUBLISHER), created[0]!.id)

    // Assert
    expect(detail).toMatchObject({
      id: created[0]!.id,
      status: 'draft',
      approval: null,
      note: '변경 0',
      createdBy: created[0] && expect.any(String),
    })
    expect(detail.changes).toHaveLength(1)
    expect(detail.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('공개 가격 감사를 50개씩 나누고, 조직 범위에는 공개 가격 감사를 포함하지 않는다', async () => {
    // Act
    const first = await queries.readAudit(changeSetContext(), { scope: PUBLIC })
    const second = await queries.readAudit(changeSetContext(), {
      scope: PUBLIC,
      cursor: first.nextCursor!,
    })
    const contract = await queries.readAudit(changeSetContext(), { scope: ORG })

    // Assert
    expect(first.items).toHaveLength(50)
    expect(first.items[0]).toMatchObject({ actorUserId: expect.any(String) })
    expect(second.items.length).toBeGreaterThan(0)
    expect(second.nextCursor).toBeNull()
    expect(
      [...first.items, ...second.items].filter(
        (item) => item.action === 'catalog.change_set_created',
      ),
    ).toHaveLength(51)
    expect(contract.items).toEqual([])
  })

  it('출처 목록은 마지막 실행을 함께 반환하고, 실행이 없는 출처는 null로 표시한다', async () => {
    // Arrange
    const idle = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',false,24)`,
      [idle],
    )
    const ingestion = new IngestionQueries(fixture.deps().unitOfWork)

    // Act
    const sources = await ingestion.listSources(changeSetContext(), PUBLIC)
    const run = sources.items.find((source) => source.lastRun !== null)!.lastRun!
    const detail = await ingestion.getRun(changeSetContext(), run.id)

    // Assert
    expect(sources.items.find((source) => source.id === idle)).toMatchObject({
      enabled: false,
      lastRun: null,
    })
    expect(run).toMatchObject({ status: 'completed', finishedAt: expect.any(String) })
    expect(detail.candidates.map((candidate) => candidate.rowLocation)).toEqual([
      '행 2',
      '행 3',
      '행 4',
    ])
    expect(await codeOf(ingestion.getRun(changeSetContext(), randomUUID()))).toBe('NOT_FOUND')
    expect(await codeOf(ingestion.getRun(changeSetContext(EDITOR), run.id))).toBe('NOT_FOUND')
    expect(await codeOf(ingestion.listSources(changeSetContext(EDITOR), PUBLIC))).toBe('FORBIDDEN')
  })

  it('검증하지 않은 초안은 승인할 수 없다', async () => {
    // Arrange
    const draft = created[1]!

    // Act
    const code = await codeOf(
      new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
        changeSetContext(),
        {
          changeSetId: draft.id,
          expectedRevisionId: draft.revision.id,
          contentHash: draft.revision.contentHash,
          validationHash: 'c'.repeat(64),
          acknowledgedWarnings: [],
        },
      ),
    )

    // Assert
    expect(code).toBe('INVALID_CHANGE_SET_TRANSITION')
  })
})
