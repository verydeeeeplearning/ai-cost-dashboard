import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { DrizzleFxRevisionStore } from '@/infrastructure/db/repositories/fx-revision-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  computeTcaRevisionHash,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { Money } from '@/domain/value-objects/money'
import { fixture, id } from '../../unit/domain/tca/ledger-fixture'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { PROJECT_ID, seedProjectFoundation } from '../../support/platform-project-db'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const fxId = id(8101)
const fx = { from: 'USD', to: 'KRW', rate: '1355.05', asOf: '2026-10-05', provider: 'ECB' as const }
const digest = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const pin = <T extends CostBoundaryRevision | CostLineRevision | CostLedgerRevision>(value: T) => ({
  ...value,
  payloadHash: computeTcaRevisionHash(value),
})
function input(rate = fx.rate) {
  const source = fixture()
  const boundary = pin({
    ...source.boundary,
    ...scope,
    createdBy: USER_ID,
    target: { type: 'project' as const, projectId: PROJECT_ID, workloadIds: [] },
    fxPolicyRevisionId: fxId,
    expectedInputs: [{ key: 'api', categoryId: 'model_api' as const, required: true }],
    categoryScope: source.boundary.categoryScope.map((category) => ({
      ...category,
      status:
        category.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
      reason:
        category.categoryId === 'model_api' ? null : 'API 원통화 환산만 검증하는 합성 경계 범위 밖',
    })),
  })
  const line = pin({
    ...source.ledger.lines[0]!,
    ...scope,
    createdBy: USER_ID,
    originalAmount: calculatedCost(Money.of(Decimal.parse('10'), 'USD')),
    fx: { revisionId: fxId, fromCurrency: 'USD', toCurrency: 'KRW', rate },
  })
  const revision = pin({ ...source.ledger, ...scope, createdBy: USER_ID, lines: [line] })
  const identity = {
    ...scope,
    id: revision.entityId,
    currentRevisionId: null,
    generation: 0,
    createdAt: revision.createdAt,
    updatedAt: revision.createdAt,
    createdBy: USER_ID,
  }
  return { boundary, line, revision, identity }
}
describe('고정 환율과 원장 원통화의 대사', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
    expect(
      (
        await database.client.query(
          "select to_regprocedure('validate_tca_fixed_fx(uuid,uuid,text,jsonb,timestamp with time zone)') is not null as ready",
        )
      ).rows,
    ).toEqual([{ ready: true }])
    await new DrizzleFxRevisionStore(database.db as unknown as PlatformDatabase).addVerified([
      {
        id: fxId,
        scope: { kind: 'public' },
        logicalKey: 'fx:USD:KRW',
        payload: fx,
        contentHash: digest(fx),
        evidenceIds: [],
        createdBy: { kind: 'system', source: 'catalog_cron' },
        createdAt: new Date('2026-10-05T00:00:00Z'),
      },
    ])
  })
  afterEach(async () => database?.close())
  const write = <T>(work: (repo: DrizzleCostLedgerRepository) => Promise<T>) =>
    database.db.transaction((tx) =>
      work(new DrizzleCostLedgerRepository(tx as unknown as PlatformDatabase, true)),
    )
  const seed = () =>
    write(async (repo) => {
      const value = input()
      await repo.insertLedger(value.identity)
      await repo.insertBoundaryRevision(value.boundary)
      await repo.insertCostLineRevision(value.line)
      expect(
        await repo.saveLedgerRevision(scope, {
          revision: value.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      return value
    })
  it('USD 원금과 고정 환율을 저장하고 최신 환율·기본 정책의 변경과 분리한다', async () => {
    const value = await seed()
    const repo = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    const fixed = await repo.getLedgerRevision(scope, value.revision.id)
    expect(fixed).not.toBeNull()
    expect(evaluateCostLedger(value.boundary, fixed!).total).toMatchObject({
      status: 'calculated',
      value: Money.of(Decimal.parse('13550.5'), 'KRW'),
    })
    const before = (
      await database.db.execute(
        sql`select payload::text as text from tca_ledger_revisions where id=${value.revision.id}`,
      )
    ).rows
    await new DrizzleFxRevisionStore(database.db as unknown as PlatformDatabase).addVerified([
      {
        id: id(8102),
        scope: { kind: 'public' },
        logicalKey: 'fx:USD:KRW',
        payload: { ...fx, rate: '1400' },
        contentHash: digest({ ...fx, rate: '1400' }),
        evidenceIds: [],
        createdBy: { kind: 'system', source: 'catalog_cron' },
        createdAt: new Date('2026-10-06T00:00:00Z'),
      },
    ])
    await database.db.execute(
      sql`insert into organization_fx_policies(organization_id,fx_revision_id,fx_scope_key,generation,updated_by,updated_at) values(${ORG_ID},${id(8102)},'public',1,${USER_ID},${new Date('2026-10-07T00:00:00Z')})`,
    )
    expect(await repo.getLedgerRevision(scope, value.revision.id)).toEqual(fixed)
    expect(
      (
        await database.db.execute(
          sql`select payload::text as text from tca_ledger_revisions where id=${value.revision.id}`,
        )
      ).rows,
    ).toEqual(before)
    expect(
      await repo.getLedgerRevision({ ...scope, organizationId: SECOND_ORG_ID }, value.revision.id),
    ).toBeNull()
    expect(
      await repo.getLedgerRevision({ ...scope, dataMode: 'customer' }, value.revision.id),
    ).toBeNull()
  })
  it('자기 해시가 맞더라도 서버 환율과 다른 환산 금액을 쓰지 못한다', async () => {
    const good = input(),
      bad = input('1400')
    await expect(
      write(async (repo) => {
        await repo.insertLedger(good.identity)
        await repo.insertBoundaryRevision(good.boundary)
        await repo.insertCostLineRevision(bad.line)
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (await database.db.execute(sql`select count(*)::int as count from tca_ledgers`)).rows[0]
        ?.count,
    ).toBe(0)
  })
  it('범위가 다른 조직 환율과 위조된 고정 원문 해시를 경계에 채택하지 못한다', async () => {
    const otherFxId = id(8103)
    await new DrizzleFxRevisionStore(database.db as unknown as PlatformDatabase).addVerified([
      {
        id: otherFxId,
        scope: { kind: 'organization', organizationId: SECOND_ORG_ID },
        logicalKey: 'fx:USD:KRW',
        payload: { ...fx, provider: 'organization' },
        contentHash: digest({ ...fx, provider: 'organization' }),
        evidenceIds: [],
        createdBy: { kind: 'user', userId: USER_ID },
        createdAt: new Date('2026-10-05T00:00:00Z'),
      },
    ])
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision(pin({ ...input().boundary, fxPolicyRevisionId: otherFxId })),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const forgedId = id(8104)
    await new DrizzleFxRevisionStore(database.db as unknown as PlatformDatabase).addVerified([
      {
        id: forgedId,
        scope: { kind: 'public' },
        logicalKey: 'fx:USD:KRW',
        payload: { ...fx, rate: '1500' },
        contentHash: 'f'.repeat(64),
        evidenceIds: [],
        createdBy: { kind: 'system', source: 'catalog_cron' },
        createdAt: new Date('2026-10-05T00:00:00Z'),
      },
    ])
    await expect(
      write((repo) =>
        repo.insertBoundaryRevision(pin({ ...input().boundary, fxPolicyRevisionId: forgedId })),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('저장소를 우회한 raw SQL도 환율의 원문과 원통화를 대사한다', async () => {
    const good = input(),
      bad = input('1400')
    await write(async (repo) => {
      await repo.insertLedger(good.identity)
      await repo.insertBoundaryRevision(good.boundary)
    })
    const line = bad.line
    await expect(
      database.db.execute(
        sql`insert into tca_cost_line_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency) values(${line.id},${ORG_ID},'demo',${line.entityId},1,null,1,${line.payloadHash},${JSON.stringify(toTcaRevisionPayload(line))}::jsonb,${USER_ID},${new Date(line.createdAt)},${line.boundaryRevisionId},${line.economicEventId},${line.sourceLineKey},${line.categoryId},${line.inclusion},null,'calculated','10','USD')`,
      ),
    ).rejects.toMatchObject({
      cause: { code: '23514', message: expect.stringMatching(/fixed FX/i) },
    })
  })
})
