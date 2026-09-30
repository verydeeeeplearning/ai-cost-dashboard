import { describe, expect, it } from 'vitest'
import type {
  EvidenceFile,
  EvidenceStore,
  EvidenceSummaryRecord,
} from '@/application/platform/ports/evidence-store'
import type { RequestContext } from '@/application/platform/request-context'
import { ReadEvidence } from '@/application/platform/use-cases/catalog/read-evidence'
import type { Actor } from '@/domain/platform/access/authorize'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { createPlatformFakes } from '../../../../support/platform-fakes'

const ORG = '00000000-0000-4000-8000-000000000201'
const OTHER_ORG = '00000000-0000-4000-8000-000000000202'
const PUBLIC_ID = '00000000-0000-4000-8000-00000000e001'
const ORG_ID_EVIDENCE = '00000000-0000-4000-8000-00000000e002'
const BILLING_ID = '00000000-0000-4000-8000-00000000e003'

function summary(
  id: string,
  scope: ReferenceScope,
  overrides: Partial<EvidenceSummaryRecord> = {},
): EvidenceSummaryRecord {
  return {
    id,
    sourceId: 'source-1',
    runId: 'run-1',
    scope,
    sourceUrl: 'upload:prices.csv',
    pageIndex: 0,
    rawHash: 'a'.repeat(64),
    byteLength: 3,
    contentType: 'text/csv',
    observedAt: new Date('2026-09-30T00:00:00.000Z'),
    parserVersion: 'price-file/1',
    sourceKind: 'price',
    published: false,
    ...overrides,
  }
}

class FakeEvidenceStore implements EvidenceStore {
  readonly scopesRead: (readonly ReferenceScope[])[] = []
  constructor(private readonly rows: readonly EvidenceSummaryRecord[]) {}

  async findSummary(id: string) {
    return this.rows.find((row) => row.id === id) ?? null
  }

  async readFile(id: string, scopes: readonly ReferenceScope[]): Promise<EvidenceFile | null> {
    this.scopesRead.push(scopes)
    const row = this.rows.find((item) => item.id === id)
    const key = (scope: ReferenceScope) =>
      scope.kind === 'public' ? 'public' : scope.organizationId
    if (row === undefined || !scopes.some((scope) => key(scope) === key(row.scope))) return null
    return { evidence: row, bytes: new TextEncoder().encode('a,b') }
  }
}

const context = (actor: Actor): RequestContext => ({
  actor,
  requestId: 'request-evidence',
  now: new Date('2026-09-30T01:00:00.000Z'),
})
const user = (
  roles: readonly ('admin' | 'editor' | 'budget_approver')[] = [],
  platformRoles: readonly ('price_publisher' | 'platform_admin')[] = [],
  organizationId = ORG,
): Actor => ({
  kind: 'user',
  userId: '00000000-0000-4000-8000-000000000101',
  verifiedEmail: 'user@example.com',
  memberships: roles.length === 0 ? [] : [{ organizationId, roles }],
  platformRoles,
})

function setup(rows: readonly EvidenceSummaryRecord[]) {
  const fakes = createPlatformFakes()
  const store = new FakeEvidenceStore(rows)
  return {
    store,
    fakes,
    useCase: new ReadEvidence({ evidence: store, unitOfWork: fakes.unitOfWork }),
  }
}

describe('ReadEvidence 요약', () => {
  it('익명 사용자는 발행한 공개 근거의 안전한 요약만 읽고, 발행하지 않은 공개 근거와 조직 근거는 찾을 수 없다', async () => {
    // Arrange
    const { useCase } = setup([
      summary(PUBLIC_ID, { kind: 'public' }, { published: true }),
      summary('00000000-0000-4000-8000-00000000e009', { kind: 'public' }),
      summary(ORG_ID_EVIDENCE, { kind: 'organization', organizationId: ORG }),
    ])
    const anonymous = context({ kind: 'anonymous' })

    // Act
    const published = await useCase.summary(anonymous, PUBLIC_ID)

    // Assert
    expect(published).toEqual({
      id: PUBLIC_ID,
      scope: { kind: 'public' },
      sourceKind: 'price',
      sourceUrl: 'upload:prices.csv',
      rawHash: 'a'.repeat(64),
      byteLength: 3,
      contentType: 'text/csv',
      observedAt: '2026-09-30T00:00:00.000Z',
      parserVersion: 'price-file/1',
      published: true,
    })
    await expect(
      useCase.summary(anonymous, '00000000-0000-4000-8000-00000000e009'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(useCase.summary(anonymous, ORG_ID_EVIDENCE)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('가격 발행자는 발행하지 않은 공개 근거를, 조직 관리자는 자기 조직의 근거를 읽는다', async () => {
    // Arrange
    const { useCase } = setup([
      summary(PUBLIC_ID, { kind: 'public' }),
      summary(ORG_ID_EVIDENCE, { kind: 'organization', organizationId: ORG }),
    ])

    // Act and Assert
    await expect(
      useCase.summary(context(user([], ['price_publisher'])), PUBLIC_ID),
    ).resolves.toMatchObject({ id: PUBLIC_ID })
    await expect(useCase.summary(context(user(['admin'])), ORG_ID_EVIDENCE)).resolves.toMatchObject(
      { id: ORG_ID_EVIDENCE },
    )
    await expect(
      useCase.summary(context(user(['admin'], [], OTHER_ORG)), ORG_ID_EVIDENCE),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('ReadEvidence 원문 파일', () => {
  it('익명 사용자는 발행한 공개 근거도 원문 파일을 받을 수 없다', async () => {
    // Arrange
    const { useCase } = setup([summary(PUBLIC_ID, { kind: 'public' }, { published: true })])

    // Act and Assert
    await expect(useCase.file(context({ kind: 'anonymous' }), PUBLIC_ID)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
  })

  it('가격 발행자는 공개 원문을 받고, 파일 접근 사실만 감사 기록에 남긴다', async () => {
    // Arrange
    const { useCase, fakes, store } = setup([summary(PUBLIC_ID, { kind: 'public' })])

    // Act
    const file = await useCase.file(context(user([], ['price_publisher'])), PUBLIC_ID)

    // Assert
    expect(new TextDecoder().decode(file.bytes)).toBe('a,b')
    expect(file.fileName).toBe(`evidence-${PUBLIC_ID}.csv`)
    expect(store.scopesRead).toEqual([[{ kind: 'public' }]])
    expect(fakes.unitOfWork.auditEvents).toEqual([
      expect.objectContaining({
        organizationId: null,
        action: 'catalog_evidence.downloaded',
        target: { type: 'evidence', id: PUBLIC_ID },
        details: { byteLength: 3 },
      }),
    ])
  })

  it('조직 근거는 계약 관리자, 청구 근거는 청구 관리자만 받고, 같은 조직의 권한 부족은 403, 다른 조직은 404다', async () => {
    // Arrange
    const { useCase } = setup([
      summary(ORG_ID_EVIDENCE, { kind: 'organization', organizationId: ORG }),
      summary(
        BILLING_ID,
        { kind: 'organization', organizationId: ORG },
        { sourceKind: 'billing_csv' },
      ),
    ])

    // Act and Assert
    await expect(useCase.file(context(user(['admin'])), ORG_ID_EVIDENCE)).resolves.toMatchObject({
      evidence: { id: ORG_ID_EVIDENCE },
    })
    await expect(useCase.file(context(user(['admin'])), BILLING_ID)).resolves.toMatchObject({
      evidence: { id: BILLING_ID },
    })
    await expect(useCase.file(context(user(['editor'])), ORG_ID_EVIDENCE)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(
      useCase.file(context(user(['budget_approver'])), BILLING_ID),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      useCase.file(context(user(['admin'], ['price_publisher'], OTHER_ORG)), ORG_ID_EVIDENCE),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('공개 가격 역할이 없는 사용자는 발행한 공개 근거의 원문을 받을 수 없고, 발행하지 않은 근거는 찾을 수 없다', async () => {
    // Arrange
    const { useCase } = setup([
      summary(PUBLIC_ID, { kind: 'public' }, { published: true }),
      summary('00000000-0000-4000-8000-00000000e009', { kind: 'public' }),
    ])
    const actor = context(user(['admin']))

    // Act and Assert
    await expect(useCase.file(actor, PUBLIC_ID)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(useCase.file(actor, '00000000-0000-4000-8000-00000000e009')).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    )
  })
})
