import { randomUUID, createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, USER_ID } from '../../../support/platform-db'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  prepareMoelPublishedLaborSource,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { ReadPublicEconomicInputs } from '@/application/enterprise/use-cases/read-public-economic-inputs'

describe('공식 임금의 실제 공개 등록과 현재 권리', () => {
  let db: TestDatabase, uow: DrizzleEnterpriseUnitOfWork, reader: MoelPublishedLaborReference
  const at = '2026-10-11T01:00:00.000Z',
    actor = {
      kind: 'user' as const,
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    scope = { scope: 'public' as const }
  const plan = prepareMoelPublishedLaborSource()
  const request = {
    kind: 'labor_statistics' as const,
    revisionId: MOEL_LABOR_REVISION_ID,
    itemId: MOEL_LABOR_ITEM_ID,
  }
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
    reader = new MoelPublishedLaborReference({
      bindings: new DrizzlePublishedPublicEconomicBindingReader(
        db.db as unknown as PlatformDatabase,
      ),
    })
  }, 60000)
  afterAll(async () => {
    await db?.close()
  })
  it('미등록 자료는 수치를 읽더라도 계산 승인하지 않는다', async () => {
    const metadata = (await reader.readFixed(request))!
    const access = await new ReadPublicEconomicAccess(uow).readCurrent(metadata)
    expect(metadata.sourceRevisionId).toBeNull()
    expect(access).toEqual({ state: 'unconfirmed', rights: null })
  })
  it('기존 공개 writer 등록 후 실제 입력을 읽고 처리권 회수시 계산만 차단한다', async () => {
    await db.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    const deps: ConstructorParameters<typeof ReviseEnterpriseEvidence>[0] = {
      uow: { run: (work) => uow.run(work) },
      clock: { now: () => at },
      ids: { next: randomUUID },
      hasher: {
        sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
      },
    }
    const source = await new ReviseEnterpriseEvidence(deps).execute(actor, scope, plan.source)
    const rights = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      scope,
      source.source.id,
      plan.rights,
      { revisionId: null, generation: 0 },
    )
    await new ChangeEnterpriseEvidenceState(deps).execute(
      actor,
      scope,
      source.source.id,
      { state: 'available', reasonCode: 'PUBLIC_LICENSE_VERIFIED' },
      { revisionId: null, generation: 0 },
    )
    const metadata = (await reader.readFixed(request))!
    expect(metadata.sourceRevisionId).toBe(source.source.id)
    const access = new ReadPublicEconomicAccess(uow)
    const inputs = new ReadPublicEconomicInputs({ reader, access, clock: deps.clock })
    const usage = {
      kind: 'labor_statistics' as const,
      purpose: 'labor_estimate' as const,
      period: metadata.sourcePeriod!,
      expectedUnit: 'KRW/worker/month',
      expectedCurrency: 'KRW',
      conditions: {},
      temporalPolicy: 'snapshot_reference' as const,
      use: 'internal_report' as const,
    }
    const before = await inputs.execute(usage)
    expect(before.items[0]!.inputStatus).toBe('available')
    expect(
      before.items[0]!.input?.kind === 'labor_statistics' &&
        before.items[0]!.input.reference.values.base,
    ).toBe('4205000')
    const pin = (await reader.readInput(request))!.sourcePinHash
    await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      scope,
      source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: rights.id, generation: 1 },
    )
    const after = await inputs.execute(usage)
    expect(after.items[0]!.inputStatus).toBe('restricted')
    expect(after.items[0]!.assessment.reasons).toContain('RIGHTS_PROCESS_DENIED')
    const current = await access.readCurrent(metadata)
    expect(current.rights!.permissions.read).toBe('allowed')
    expect((await reader.readInput(request))!.sourcePinHash).toBe(pin)
  }, 30000)
})
