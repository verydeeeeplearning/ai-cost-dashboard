import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from '../../../support/platform-db'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import {
  prepareMoelPublishedLaborSource,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_NORMALIZED_HASH,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import type { DecisionAnalysisLaborSelection } from '@/domain/enterprise/decision-analysis-labor'

describe('공식 임금 모델 입력의 실제 SQL 등록과 권리 replay', () => {
  let db: TestDatabase,
    uow: DrizzleEnterpriseUnitOfWork,
    adapter: PublishedDecisionAnalysisLaborInputs,
    selection: DecisionAnalysisLaborSelection
  let deps: ConstructorParameters<typeof ReviseEnterpriseEvidence>[0],
    sourceId: string,
    rightsId: string
  const at = '2026-10-11T01:00:00.000Z',
    actor = {
      kind: 'user' as const,
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    context = { actor, requestId: 'sql-labor', now: new Date(at) },
    scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
    publicScope = { scope: 'public' as const }
  const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    plan = prepareMoelPublishedLaborSource()
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
    adapter = new PublishedDecisionAnalysisLaborInputs(uow)
    await db.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    deps = {
      uow: { run: (work) => uow.run(work) },
      clock: { now: () => at },
      ids: { next: randomUUID },
      hasher: { sha256Hex: async (text) => createHash('sha256').update(text).digest('hex') },
    }
    sourceId = (await new ReviseEnterpriseEvidence(deps).execute(actor, publicScope, plan.source))
      .source.id
    rightsId = (
      await new ReviewEnterpriseSourceRights(deps).execute(
        actor,
        publicScope,
        sourceId,
        plan.rights,
        { revisionId: null, generation: 0 },
      )
    ).id
    await new ChangeEnterpriseEvidenceState(deps).execute(
      actor,
      publicScope,
      sourceId,
      { state: 'available', reasonCode: 'PUBLIC_LICENSE_VERIFIED' },
      { revisionId: null, generation: 0 },
    )
    const value = await uow.readSnapshot((tx) =>
      tx.publicEconomicInputs!.readInput({
        kind: 'labor_statistics',
        revisionId: MOEL_LABOR_REVISION_ID,
        itemId: MOEL_LABOR_ITEM_ID,
      }),
    )
    if (!value || value.kind !== 'labor_statistics')
      throw new Error('등록한 공식 임금이 필요합니다.')
    selection = {
      alternativeRevisionId: randomUUID(),
      reference: {
        revisionId: MOEL_LABOR_REVISION_ID,
        itemId: MOEL_LABOR_ITEM_ID,
        normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
      },
      roleId: 'representative-worker',
      population: value.reference.population,
      timeBasis: 'worked',
      reason: '전국 전체 직무 통계를 대표 역할의 참조로 명시 채택합니다.',
    }
  }, 60000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await db?.close()
  })
  const read = (purpose: 'read' | 'process') =>
    uow.readSnapshot((tx) =>
      adapter.read(context, { scope, period, selections: [selection], purpose }, tx),
    )
  it('실제 고정 등록과 같은 transaction 권리를 사용하며 공개 단가를 기존 값으로 대체하지 않는다', async () => {
    const calls = vi.spyOn(uow, 'readSnapshot')
    const basis = (await read('process'))[0]!
    expect(calls).toHaveBeenCalledTimes(1)
    calls.mockRestore()
    expect(basis.sourceRevisionId).toBe(sourceId)
    expect(basis.reference.values.base).toBe('4205000')
    expect(basis.reference.monthlyHours?.value).toBe('153.8')
    expect(basis.source.effectivePeriod).toBeNull()
    const before = (await read('read'))[0]!
    const next = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicScope,
      sourceId,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: rightsId, generation: 1 },
    )
    rightsId = next.id
    expect(await read('read')).toEqual([before])
    await expect(read('process')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('현재 요청자 조직 접근과 원천 읽기 철회는 고정 읽기도 차단한다', async () => {
    await expect(
      uow.readSnapshot((tx) =>
        adapter.read(
          context,
          {
            scope: { ...scope, organizationId: randomUUID() },
            period,
            selections: [selection],
            purpose: 'read',
          },
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicScope,
      sourceId,
      { ...plan.rights, permissions: { ...plan.rights.permissions, read: 'denied' } },
      { revisionId: rightsId, generation: 2 },
    )
    await expect(read('read')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
