import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSharedResourceProductionFixture } from '../../support/shared-resource-production'
import { syntheticScenario } from '../../support/application'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { sumSharedResourceOriginals } from '@/domain/tca/shared-resource-allocation'
import { readFixedSharedResourceAllocation } from '@/application/tca/shared-resource-allocation-source'
import { PlatformError } from '@/application/platform/platform-errors'

describe('공유 원천→정식0049→native TC production 연결', () => {
  let f: Awaited<ReturnType<typeof createSharedResourceProductionFixture>>
  beforeEach(async () => {
    f = await createSharedResourceProductionFixture()
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f?.database.close()
  })
  async function save(key = randomUUID()) {
    const preview = await f.commands.preview(f.context, f.selection)
    const input = { ...f.body, previewFingerprint: preview.previewFingerprint },
      response = await f.post('sharedResourceCreate', input, key),
      body = await response.json()
    expect(response.status, JSON.stringify(body)).toBe(201)
    return { body, input, key }
  }
  async function freeze(
    revision: { id: string; payloadHash: string },
    reasonCode = 'OUTCOME_UNCONFIRMED',
  ) {
    const boundary = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.costLedgers.getBoundaryRevision(f.scope, f.fixed.boundary.id),
    )
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: boundary!.id,
        boundaryHash: boundary!.payloadHash,
        ledgerRevisionId: revision.id,
        ledgerHash: revision.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode },
      },
    })
    const preview = await f.tca.preview(f.context, scenario)
    return f.deps.unitOfWork.writeSnapshot((tx) =>
      f.tca.freeze(f.context, { scenario, previewFingerprint: preview.fingerprint }, tx),
    )
  }
  it('원금200만원의 서비스120·다른업무60·미배분20을 고정하고 native TC120만만 저장·조회·CSV로 반환한다', async () => {
    const { body } = await save(),
      record = await freeze(body.revision)
    expect(body.total.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1200000', currency: 'KRW' },
    })
    expect(body.allocation).toMatchObject({
      original: { value: { amount: '2000000' } },
      unallocated: { value: { amount: '200000' } },
      realizedSavings: false,
    })
    expect(
      body.allocation.allocations.map(
        (r: { cost: { value: { amount: string } } }) => r.cost.value.amount,
      ),
    ).toEqual(['1200000', '600000'])
    expect(body.revision.lines[0].tags[1]).toMatch(
      /^shared-resource-chain\/v1:[a-f0-9]{64}:[a-f0-9]{64}:[a-f0-9]{64}$/,
    )
    expect(record.document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '1200000', currency: 'KRW' },
    })
    expect(record.document.result.syntheticDependency).toBe(true)
    expect((await f.tca.read(f.context, f.scope, record.id)).document).toEqual(record.document)
    expect(
      JSON.stringify(
        await f.tca.exportCsv(f.context, f.scope, {
          runId: record.id,
          expectedFingerprint: record.document.fingerprint,
          projection: 'full',
        }),
      ),
    ).toContain('1200000')
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
      readFixedSharedResourceAllocation(tx, f.scope, f.fixed.allocation.id),
    )
    const aggregate = sumSharedResourceOriginals(f.scope, [fixed!, fixed!]).total
    expect(aggregate.status === 'calculated' && aggregate.value.amount.toString()).toBe('2000000')
    const read = await f.routes.sharedResourceRead(
      new Request('http://localhost/api?dataMode=demo'),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          ledgerRevisionId: body.revision.id,
        }),
      },
    )
    expect(read.status).toBe(200)
  })
  it('같은 명령은 원장·감사를 추가하지 않고 오래된 preview와 다른 본문은409다', async () => {
    const saved = await save(),
      count = (await f.database.client.query('select id from audit_events')).rows.length
    expect((await f.post('sharedResourceCreate', saved.input, saved.key)).status).toBe(201)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(count)
    expect(
      (
        await f.post(
          'sharedResourceCreate',
          { ...saved.input, previewFingerprint: 'a'.repeat(64) },
          saved.key,
        )
      ).status,
    ).toBe(409)
    expect(
      (await f.post('sharedResourceCreate', { ...saved.input, previewFingerprint: 'a'.repeat(64) }))
        .status,
    ).toBe(409)
  })
  it('임의 배부 원금·event·pool ID와 전체 hash를 재계산한 손상을 저장소와 SQL이 거부한다', async () => {
    const { body } = await save(),
      line = body.revision.lines[0]
    const forged = {
      ...line,
      id: randomUUID(),
      entityId: randomUUID(),
      originalAmount: { status: 'calculated', value: { amount: '2000000', currency: 'KRW' } },
    }
    forged.payloadHash = computeTcaRevisionHash(forged)
    await expect(
      f.deps.unitOfWork.writeSnapshot((tx) => tx.costLedgers.insertCostLineRevision(forged)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      f.database.client.query(
        `insert into tca_cost_line_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency) values($1,$2,'demo',$3,1,null,1,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,'separate',null,'calculated','2000000','KRW')`,
        [
          forged.id,
          f.scope.organizationId,
          forged.entityId,
          forged.payloadHash,
          JSON.stringify(forged),
          forged.createdBy,
          forged.createdAt,
          forged.boundaryRevisionId,
          forged.economicEventId,
          forged.sourceLineKey,
          forged.categoryId,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })
  it('viewer는 합성 가정을 읽지만 신규 freeze·replay는 거부하며 membership 회수 후 조회·CSV도 차단한다', async () => {
    const saved = await save(),
      record = await freeze(saved.body.revision)
    await f.database.client.query(
      `update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2`,
      [f.scope.organizationId, f.context.actor.kind === 'user' ? f.context.actor.userId : ''],
    )
    const visible = await f.tca.read(f.context, f.scope, record.id)
    expect(visible.access).toBe('available')
    expect(visible.document).toEqual(record.document)
    await expect(freeze(saved.body.revision, 'CHANGED_INPUT')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect((await f.post('sharedResourceCreate', saved.input, saved.key)).status).toBe(403)
    await f.database.client.query(
      "update memberships set status='removed',removed_at='2026-11-01T00:00:00Z' where organization_id=$1",
      [f.scope.organizationId],
    )
    await expect(f.tca.read(f.context, f.scope, record.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(
      f.tca.exportCsv(f.context, f.scope, {
        runId: record.id,
        expectedFingerprint: record.document.fingerprint,
        projection: 'full',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      (await f.deps.unitOfWork.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)))
        ?.document,
    ).toEqual(record.document)
  })
  it('정식162table 암호화 백업에서 공유 boundary·line·TC를 실제 strict reader로 복원한다', async () => {
    const { body } = await save()
    await freeze(body.revision)
    const reader = vi.spyOn(DrizzleCostLedgerRepository.prototype, 'getLedgerRevision'),
      passphrase = 'synthetic-shared-native-restore'
    const archive = await createPgliteBackup(f.database.client, passphrase),
      payload = decryptBackup(archive, passphrase)
    expect(await restoreBackup(archive, passphrase)).toEqual(payload.snapshot)
    expect(reader).toHaveBeenCalledWith(f.scope, body.revision.id)
  }, 180000)
  it('같은 원금의 새 현금 관점에 지급일이 없으면 native TC를 0으로 채우지 않고 unknown을 유지한다', async () => {
    const poolInput = {
        ...f.fixed.pool,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: f.fixed.pool.id,
        costLines: f.fixed.pool.costLines.map((line) => ({
          ...line,
          recognitionBasis: 'cash' as const,
        })),
      },
      pool = { ...poolInput, payloadHash: computeInvestmentRevisionHash(poolInput) },
      allocationInput = {
        ...f.fixed.allocation,
        id: randomUUID(),
        entityId: randomUUID(),
        revisionNo: 1,
        parentRevisionId: null,
        poolRevisionId: pool.id,
      },
      allocation = {
        ...allocationInput,
        payloadHash: computeInvestmentRevisionHash(allocationInput),
      },
      boundaryInput = {
        ...f.fixed.boundary,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: f.fixed.boundary.id,
        allocationPolicyRevisionId: allocation.id,
        recognitionBasis: 'nominal_cash' as const,
      },
      boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    await f.deps.unitOfWork.writeSnapshot(async (tx) => {
      expect(
        await tx.resources.saveRevision(f.scope, {
          revision: pool,
          expectedRevisionId: f.fixed.pool.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
      await tx.allocations.insertAllocation(
        {
          ...f.scope,
          id: allocation.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: allocation.createdAt,
          updatedAt: allocation.createdAt,
          createdBy: allocation.createdBy,
          archivedAt: null,
        },
        allocation,
      )
      expect(
        await tx.allocations.saveAllocationRevision(f.scope, {
          revision: allocation,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await tx.costLedgers.insertBoundaryRevision(boundary)
    })
    const selection = {
        scope: f.scope,
        boundaryRevisionId: boundary.id,
        allocationRevisionId: allocation.id,
      },
      preview = await f.commands.preview(f.context, selection),
      view = await f.deps.unitOfWork.writeSnapshot((tx) =>
        f.commands.save(
          f.context,
          { ...selection, previewFingerprint: preview.previewFingerprint },
          tx,
        ),
      )
    expect(view.revision.lines[0]?.cashDate).toBeNull()
    expect(view.total.total.status).toBe('unknown')
    expect(view.total.rows[0]?.cost.status).toBe('unknown')
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.costLedgers.getBoundaryRevision(f.scope, f.fixed.boundary.id),
      ),
    ).toMatchObject({
      recognitionBasis: 'period_cost',
      allocationPolicyRevisionId: f.fixed.allocation.id,
    })
  })
  it('동일 tx 감사 append 실패는 원장 identity·행·개정·감사를 모두 rollback한다', async () => {
    const preview = await f.commands.preview(f.context, f.selection)
    await expect(
      f.deps.unitOfWork.writeSnapshot((tx) =>
        f.commands.save(
          f.context,
          { ...f.selection, previewFingerprint: preview.previewFingerprint },
          {
            ...tx,
            audit: {
              append: async () => {
                throw new PlatformError('VALIDATION_FAILED')
              },
            },
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    for (const table of [
      'tca_ledgers',
      'tca_cost_line_revisions',
      'tca_ledger_revisions',
      'audit_events',
    ])
      expect((await f.database.client.query(`select id from ${table}`)).rows).toHaveLength(0)
  })
  it('원금이 같아도 고정 poolHash를 자기일치하게 위조한 암호화 백업은 strict 복원을 거부한다', async () => {
    const { body } = await save()
    await freeze(body.revision)
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.resources.getRevision(f.scope, f.fixed.pool.id),
      ),
      changed = { ...fixed!, name: '합성 원천 변경 반례' },
      forged = { ...changed, payloadHash: computeInvestmentRevisionHash(changed) }
    // 이 시험의 메모리 DB에서만 불변 trigger를 잠시 내려 전체 hash가 맞는 손상 dump를 만듭니다.
    await f.database.client.exec(
      'alter table enterprise_resource_pool_revisions disable trigger enterprise_resource_pool_revisions_immutable',
    )
    try {
      await f.database.client.query(
        'update enterprise_resource_pool_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
        [JSON.stringify(forged), forged.payloadHash, forged.id],
      )
    } finally {
      await f.database.client.exec(
        'alter table enterprise_resource_pool_revisions enable trigger enterprise_resource_pool_revisions_immutable',
      )
    }
    const archive = await createPgliteBackup(f.database.client, 'synthetic-shared-hash-forgery')
    await expect(restoreBackup(archive, 'synthetic-shared-hash-forgery')).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  }, 180000)
})
