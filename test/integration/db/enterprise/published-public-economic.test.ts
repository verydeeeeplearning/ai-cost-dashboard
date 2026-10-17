import { randomUUID, createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, USER_ID, ORG_ID } from '../../../support/platform-db'
import {
  DrizzleEnterpriseUnitOfWork,
  createEnterpriseReadPorts,
} from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import {
  PublishedPublicEconomicRegistry,
  preparePublishedPublicEconomicSources,
} from '@/infrastructure/enterprise/published-public-economic-registry'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import { ReadPublicEconomicInputs } from '@/application/enterprise/use-cases/read-public-economic-inputs'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

const at = '2026-10-11T01:00:00.000Z'
const actor = {
  kind: 'user' as const,
  userId: USER_ID,
  verifiedEmail: null,
  memberships: [],
  platformRoles: [],
}
const publicContext = { scope: 'public' as const }
const period = {
  start: '2026-10-01T00:00:00.000Z',
  end: '2026-11-01T00:00:00.000Z',
  timeZone: 'UTC',
}
const usage = {
  purpose: 'cost_estimate' as const,
  period,
  expectedUnit: 'USD/1M tokens',
  expectedCurrency: 'USD',
  conditions: { model: 'gemini-2.5-flash-lite' },
  temporalPolicy: 'snapshot_reference' as const,
  use: 'internal_report' as const,
}
const request = {
  kind: 'api_price' as const,
  revisionId: 'gemini-api-2026-10-11',
  itemId: 'gemini-2.5-flash-lite:input_token',
}

describe('실제 공개 evidence writer와 수치 적용의 SQL 경계', () => {
  let db: TestDatabase, uow: DrizzleEnterpriseUnitOfWork, registry: PublishedPublicEconomicRegistry
  let deps: ConstructorParameters<typeof ReviseEnterpriseEvidence>[0]
  const sourceIds: string[] = []
  const rightsIds: string[] = []
  const stateIds: string[] = []
  const plans = preparePublishedPublicEconomicSources()
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
    registry = new PublishedPublicEconomicRegistry(
      new DrizzlePublishedPublicEconomicBindingReader(db.db as unknown as PlatformDatabase),
    )
    deps = {
      uow: { run: (work) => uow.run(work) },
      clock: { now: () => at },
      ids: { next: randomUUID },
      hasher: { sha256Hex: async (text) => createHash('sha256').update(text).digest('hex') },
    }
  })
  afterAll(async () => {
    await db?.close()
  })
  it('actor 역할 문자열만으로 공개 출처를 설치하지 못한다', async () => {
    await expect(
      new ReviseEnterpriseEvidence(deps).execute(
        { ...actor, platformRoles: ['price_publisher'] },
        publicContext,
        plans[0]!.source,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const metadata = await registry.readFixed(request)
    expect(metadata?.sourceRevisionId).toBeNull()
  })
  it('공개 출처·권리·available 명령을 거쳐 실제 UUID를 연결한다', async () => {
    await db.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    for (const plan of plans) {
      const source = await new ReviseEnterpriseEvidence(deps).execute(
        actor,
        publicContext,
        plan.source,
      )
      const rights = await new ReviewEnterpriseSourceRights(deps).execute(
        actor,
        publicContext,
        source.source.id,
        plan.rights,
        { revisionId: null, generation: 0 },
      )
      const state = await new ChangeEnterpriseEvidenceState(deps).execute(
        actor,
        publicContext,
        source.source.id,
        { state: 'available', reasonCode: 'PUBLIC_LICENSE_VERIFIED' },
        { revisionId: null, generation: 0 },
      )
      sourceIds.push(source.source.id)
      rightsIds.push(rights.id)
      stateIds.push(state.id)
    }
    expect((await registry.readFixed(request))?.sourceRevisionId).toBe(sourceIds[0])
    const inspected = await new InspectPublicEconomicReference({
      reader: registry,
      access: new ReadPublicEconomicAccess(uow),
      clock: { now: () => at },
    }).execute(request, usage)
    expect(inspected.assessment).toMatchObject({
      canEstimate: true,
      warnings: expect.arrayContaining(['SNAPSHOT_ASSUMPTION_REQUIRED']),
    })
    expect(
      (
        await new InspectPublicEconomicReference({
          reader: registry,
          access: new ReadPublicEconomicAccess(uow),
          clock: { now: () => at },
        }).execute(request, { ...usage, temporalPolicy: 'effective_period' })
      ).assessment.canEstimate,
    ).toBe(false)
  })
  it('공통 임금 조회가 실제 저장된 출처·사용권을 확인하고 처리권 철회를 적용한다', async () => {
    const index = plans.findIndex((plan) => plan.revisionId === 'moel-labor-2025-2026-02-26')
    expect(index).toBeGreaterThanOrEqual(0)
    const reader = new ReadPublicEconomicInputs({
      reader: registry,
      access: new ReadPublicEconomicAccess(uow),
      clock: { now: () => at },
    })
    const selection = {
      ...usage,
      kind: 'labor_statistics' as const,
      purpose: 'labor_estimate' as const,
      expectedUnit: 'KRW/worker/month',
      expectedCurrency: 'KRW',
      conditions: { region: '전국' },
    }
    const result = await reader.execute(selection)
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      inputStatus: 'available',
      metadata: { sourceRevisionId: sourceIds[index], syntheticDependency: false },
      input: { reference: { values: { base: '4205000' }, monthlyHours: { value: '153.8' } } },
    })
    await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[index]!,
      {
        ...plans[index]!.rights,
        permissions: { ...plans[index]!.rights.permissions, process: 'denied' },
      },
      { revisionId: rightsIds[index]!, generation: 1 },
    )
    const denied = await reader.execute(selection)
    expect(denied.items[0]).toMatchObject({ input: null, inputStatus: 'restricted' })
    expect(denied.items[0]!.assessment.reasons).toContain('RIGHTS_PROCESS_DENIED')
    expect(denied.items[0]!.metadata.normalizedHash).toBe(result.items[0]!.metadata.normalizedHash)
  })
  it('same-tx adapter가 실제 가격·FX만 반환하고 권리 개정으로 고정 지문을 바꾸지 않는다', async () => {
    const adapter = new PublishedDecisionAnalysisPublicInputs(uow)
    const selection = {
      scope: { organizationId: ORG_ID, dataMode: 'demo' as const },
      period,
      temporalPolicy: 'snapshot_reference' as const,
      priceIds: [
        'gemini-api-2026-10-11:gemini-2.5-flash-lite:input_token',
        'gemini-api-2026-10-11:gemini-2.5-flash-lite:output_token',
      ],
      fxId: 'ecb-fx-2026-10-09:USD-KRW',
      purpose: 'process' as const,
    }
    const read = (now = at, purpose: 'read' | 'process' = 'process') =>
      db.db.transaction((database) => {
        const connection = database as unknown as PlatformDatabase
        return adapter.read(
          { actor, requestId: randomUUID(), now: new Date(now) },
          { ...selection, purpose },
          {
            ...createEnterpriseReadPorts(connection),
            publicEconomicInputs: new PublishedPublicEconomicRegistry(
              new DrizzlePublishedPublicEconomicBindingReader(connection),
            ),
          },
        )
      })
    const original = await read()
    expect(original.prices.map((value) => value.price.rate)).toEqual(['0.10', '0.40'])
    expect(original.fx).toMatchObject({ asOf: '2026-10-09', provider: 'ECB', scope: 'public' })
    const renewed = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      {
        ...plans[0]!.rights,
        validUntil: '2026-10-11T01:00:01.000Z',
        restrictions: [...plans[0]!.rights.restrictions, '현재 검토 기록 추가'],
      },
      { revisionId: rightsIds[0]!, generation: 1 },
    )
    expect((await read()).snapshotHash).toBe(original.snapshotHash)
    await expect(read('2026-10-11T01:00:02.000Z')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(read('2026-10-11T01:00:02.000Z', 'read')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    const denied = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      { ...plans[0]!.rights, permissions: { ...plans[0]!.rights.permissions, process: 'denied' } },
      { revisionId: renewed.id, generation: 2 },
    )
    await expect(read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await read(at, 'read')).snapshotHash).toBe(original.snapshotHash)
    const restored = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      plans[0]!.rights,
      { revisionId: denied.id, generation: 3 },
    )
    const unreadable = await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      { ...plans[0]!.rights, permissions: { ...plans[0]!.rights.permissions, read: 'denied' } },
      { revisionId: restored.id, generation: 4 },
    )
    await expect(read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(read(at, 'read')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      plans[0]!.rights,
      { revisionId: unreadable.id, generation: 5 },
    )
    expect((await read()).snapshotHash).toBe(original.snapshotHash)
    expect(original.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          publisher: 'Google',
          licenseName: 'CC BY 4.0',
          effectivePeriod: null,
        }),
        expect.objectContaining({
          publisher: 'European Central Bank',
          attribution: expect.stringContaining('available free of charge'),
        }),
      ]),
    )
    const before = (
      await db.client.query<{ count: number }>(
        'select count(*)::int as count from enterprise_evidence_source_revisions',
      )
    ).rows[0]!.count
    await read()
    expect(
      (
        await db.client.query<{ count: number }>(
          'select count(*)::int as count from enterprise_evidence_source_revisions',
        )
      ).rows[0]!.count,
    ).toBe(before)
    await new ChangeEnterpriseEvidenceState(deps).execute(
      actor,
      publicContext,
      sourceIds[0]!,
      { state: 'withdrawn', reasonCode: 'PUBLIC_RIGHTS_WITHDRAWN' },
      { revisionId: stateIds[0]!, generation: 1 },
    )
    await expect(read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(read(at, 'read')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await registry.readInput(request))?.fixed.revisionId).toBe(request.revisionId)
  })
  it('조건부 가격은 실제 출처·이용권을 확인하고 일반 요금 소비자의 오채택을 거부한다', async () => {
    const index = plans.findIndex((plan) => plan.revisionId === 'claude-api-2026-10-16')
    expect(index).toBeGreaterThanOrEqual(0)
    const now = '2026-10-16T01:00:00.000Z'
    const reader = new ReadPublicEconomicInputs({
      reader: registry,
      access: new ReadPublicEconomicAccess(uow),
      clock: { now: () => now },
    })
    const selection = {
      ...usage,
      kind: 'api_price' as const,
      conditions: {
        model: 'claude-haiku-4-5',
        dimension: 'cache_write',
        batch: 'false',
        cacheTtlSeconds: '300',
      },
    }
    const result = await reader.execute(selection)
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      inputStatus: 'available',
      metadata: { sourceRevisionId: sourceIds[index], effectivePeriod: null },
      input: { price: { rate: '1.25', conditions: { cacheTtlSeconds: 300 } } },
    })
    const adapter = new PublishedDecisionAnalysisPublicInputs(uow)
    const read = (ids: string[]) =>
      uow.readSnapshot((tx) =>
        adapter.read(
          { actor, requestId: randomUUID(), now: new Date(now) },
          {
            scope: { organizationId: ORG_ID, dataMode: 'demo' },
            period,
            temporalPolicy: 'snapshot_reference',
            purpose: 'process',
            priceIds: ids,
            fxId: null,
          },
          tx,
        ),
      )
    const prefix = 'claude-api-2026-10-16:claude-haiku-4-5'
    const standard = await read([
      `${prefix}:input_token:standard`,
      `${prefix}:output_token:standard`,
    ])
    expect(standard.prices.map((row) => row.price.rate)).toEqual(['1', '5'])
    expect(standard.sources[0]).toMatchObject({ publisher: 'Anthropic', effectivePeriod: null })
    await expect(
      read([`${prefix}:input_token:batch`, `${prefix}:output_token:standard`]),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    await new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      publicContext,
      sourceIds[index]!,
      {
        ...plans[index]!.rights,
        permissions: { ...plans[index]!.rights.permissions, process: 'denied' },
      },
      { revisionId: rightsIds[index]!, generation: 1 },
    )
    expect((await reader.execute(selection)).items[0]).toMatchObject({
      input: null,
      inputStatus: 'restricted',
    })
  })
})
