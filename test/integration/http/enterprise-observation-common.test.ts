import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import {
  Observations,
  type ObservationDependencies,
} from '@/application/enterprise/use-cases/observations'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  createObservationFixture,
  observationContext,
  observationScope as scope,
  observationDefinition,
  observationMeasurementFields,
} from '../../support/enterprise-observations'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  fixedEvidenceRevision,
  evidenceId,
} from '../../support/enterprise-evidence'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../support/platform-db'
import { callRoute } from '../../support/http'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
let f: Awaited<ReturnType<typeof createObservationFixture>>
let unitOfWork: DrizzleEnterpriseObservationUnitOfWork
let dependencies: ObservationDependencies
let routes: ReturnType<typeof createEnterpriseObservationRoutes>
const context = { ...scope, scope: 'organization' as const }
const source = fixedEvidenceRevision({
  ...evidenceSource,
  context,
  sourceKind: 'synthetic_fixture' as const,
})
const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind })
const state = fixedEvidenceRevision({ ...evidenceAvailable, context })
const req = (method: string, body?: unknown, key = randomUUID()) =>
  new Request('https://example.test/api/local?dataMode=demo', {
    method,
    headers:
      method === 'GET'
        ? {}
        : {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-local-token',
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
function factory(deps = dependencies) {
  const parsed = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:3180/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error('synthetic config')
  return createEnterpriseObservationRoutes({
    ...deps,
    config: parsed.config,
    requestId: randomUUID,
    now: () => 1,
    requestNow: () => observationContext.now,
    log: () => {},
    currentActor: { current: async () => observationContext.actor },
    idempotency: {
      store: new DrizzleIdempotencyStore(f.database.db as unknown as PlatformDatabase),
      unitOfWork,
      hasher: deps.hasher,
    },
  })
}
beforeEach(async () => {
  f = await createObservationFixture()
  unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(
    f.database.db as unknown as PlatformDatabase,
  )
  dependencies = {
    ...f.dependencies,
    unitOfWork,
    recordObservationAudit: recordEnterpriseObservationAudit,
  }
  routes = factory()
  await unitOfWork.run(async ({ evidence }) => {
    await evidence.insertSource({ ...evidenceIdentity, context })
    await evidence.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await evidence.saveRightsRevision(context, {
      revision: rights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await evidence.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
  })
})
afterEach(async () => f?.close())
const valueBody = () => ({
  dataMode: 'demo',
  expectedRevisionId: null,
  expectedGeneration: 0,
  fields: {
    recordKind: 'value_claim',
    serviceId: observationDefinition.serviceId,
    period: observationDefinition.period,
    currency: 'KRW',
    recognitionBasis: 'period_cost',
    scopeKey: 'tca',
    kind: 'potential_labor',
    amount: '100',
    effectKey: 'draft-effect',
    duplicateResolution: 'unresolved',
    state: 'draft',
    evidenceRevisionIds: [],
    adjustments: [],
    syntheticDependency: true,
  },
})
async function preview() {
  return new Observations(dependencies).previewMeasurement(observationContext, {
    scope,
    fields: { ...observationMeasurementFields(), sourceRevisionId: source.id },
    sourceText: f.sourceText,
    sourceLocation: 'upload:synthetic-local-observation',
  })
}
async function confirmed() {
  const commands = new Observations(dependencies)
  const p = await preview()
  const v = await commands.validateMeasurement(observationContext, {
    scope,
    importId: p.import.id,
    expectedGeneration: 0,
    mappingRevisionId: p.import.mappingRevisionId,
  })
  return commands.confirmMeasurement(observationContext, {
    scope,
    importId: p.import.id,
    expectedImportGeneration: 1,
    validationHash: v.validationHash,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
}
describe('실제 관측 common UoW·권리·등록 감사 연결', () => {
  it.each([false, true])(
    '측정·편익 개정의 로컬 복원에서 내부 변조(%s)를 strict reader로 확인한다',
    async (tampered) => {
      await confirmed()
      await callRoute(routes.observationRevise, req('POST', valueBody()), {
        organizationId: ORG_ID,
      })
      if (tampered) {
        await f.database.client.exec('alter table observation_revisions disable trigger user')
        await f.database.client.query(
          "update observation_revisions set payload=jsonb_set(payload,'{amount}','\"999999\"'::jsonb) where record_kind='value_claim'",
        )
        await f.database.client.exec('alter table observation_revisions enable trigger user')
      }
      const passphrase = 'synthetic-local-observation-backup-only'
      const archive = await createPgliteBackup(f.database.client, passphrase)
      if (tampered) await expect(restoreBackup(archive, passphrase)).rejects.toThrow()
      else {
        const restored = await restoreBackup(archive, passphrase)
        expect(restored.tables.find((t) => t.name === 'observation_revisions')?.count).toBe(1)
        expect(restored.tables.find((t) => t.name === 'measurement_dataset_revisions')?.count).toBe(
          1,
        )
      }
    },
  )
  it('HTTP 저장·감사·멱등이 같은 tx이고 현재 membership 회수 뒤 replay를 거부한다', async () => {
    const key = randomUUID(),
      body = valueBody(),
      params = { organizationId: ORG_ID }
    const first = await callRoute(routes.observationRevise, req('POST', body, key), params)
    expect(first.status).toBe(201)
    const replay = await callRoute(routes.observationRevise, req('POST', body, key), params)
    expect(replay.body).toEqual(first.body)
    expect(
      (await f.database.client.query('select action,organization_id,details from audit_events'))
        .rows,
    ).toMatchObject([
      {
        action: 'enterprise.observation.revised',
        organization_id: ORG_ID,
        details: { recordKind: 'value_claim', generation: 1 },
      },
    ])
    expect(
      (await f.database.client.query('select id from observation_revisions')).rows,
    ).toHaveLength(1)
    await f.database.client.query(
      'delete from memberships where organization_id=$1 and user_id=$2',
      [ORG_ID, USER_ID],
    )
    expect((await callRoute(routes.observationRevise, req('POST', body, key), params)).status).toBe(
      404,
    )
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(1)
  })
  it('감사 append 뒤 실패도 identity·revision·감사 전체를 rollback한다', async () => {
    const failing = factory({
      ...dependencies,
      recordObservationAudit: async (...args) => {
        await recordEnterpriseObservationAudit(...args)
        throw new Error('합성 감사 실패')
      },
    })
    expect(
      (
        await callRoute(failing.observationRevise, req('POST', valueBody()), {
          organizationId: ORG_ID,
        })
      ).status,
    ).toBe(500)
    for (const table of ['observation_entities', 'observation_revisions', 'audit_events'])
      expect((await f.database.client.query(`select id from ${table}`)).rows).toHaveLength(0)
  })
  it('실제 current rights로 측정 확정하고 조회는 readonly 포트만 제공한다', async () => {
    const result = await confirmed()
    expect(result.revision.records).toHaveLength(1)
    await unitOfWork.readSnapshot(async (tx) => {
      expect('save' in tx.observations).toBe(false)
      expect('audit' in tx).toBe(false)
      expect((await tx.observationRights.current(scope, source.id)).id).toBe(rights.id)
      await expect(
        tx.observationRights.current({ ...scope, dataMode: 'customer' }, source.id),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        tx.observationRights.current({ ...scope, organizationId: SECOND_ORG_ID }, source.id),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })
    expect(
      (await f.database.client.query('select action from audit_events order by occurred_at,id'))
        .rows,
    ).toHaveLength(3)
  })
  it('process 회수·철회 뒤 read 허용은 과거 조회를 유지하며 새 수입을 막는다', async () => {
    const result = await confirmed()
    const changed = fixedEvidenceRevision({
      ...rights,
      id: evidenceId(2951),
      revisionNo: 2,
      parentRevisionId: rights.id,
      permissions: { ...rights.permissions, process: 'denied' as const },
    })
    const withdrawn = fixedEvidenceRevision({
      ...state,
      id: evidenceId(2952),
      revisionNo: 2,
      parentRevisionId: state.id,
      state: 'withdrawn' as const,
      reasonCode: 'SYNTHETIC_WITHDRAWAL',
    })
    await unitOfWork.run(async ({ evidence }) => {
      await evidence.saveRightsRevision(context, {
        revision: changed,
        expectedRevisionId: rights.id,
        expectedGeneration: 1,
      })
      await evidence.saveSourceState(context, {
        revision: withdrawn,
        expectedRevisionId: state.id,
        expectedGeneration: 1,
      })
    })
    const read = await new Observations(dependencies).readMeasurement(
      observationContext,
      scope,
      result.revision.id,
      'dataset',
    )
    expect(read).toMatchObject({
      revision: { id: result.revision.id, payloadHash: result.revision.payloadHash },
    })
    await expect(preview()).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect((await f.database.client.query('select id from measurement_imports')).rows).toHaveLength(
      1,
    )
  })
  it('metric 판단은 실제 dataset의 기간·단위로 계산하고 GET은 신호를 저장하지 않는다', async () => {
    const result = await confirmed(),
      commands = new Observations(dependencies)
    const fields = {
      recordKind: 'review_condition' as const,
      serviceId: observationDefinition.serviceId,
      targetRevisionId: result.revision.id,
      condition: {
        kind: 'metric' as const,
        metric: 'valid_outcomes',
        period: result.revision.period,
        operator: 'gte' as const,
        threshold: '1',
        unit: result.revision.unit,
      },
    }
    const condition = await commands.revise(observationContext, {
      scope,
      fields,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const before = (await f.database.client.query('select id from observation_revisions')).rows
      .length
    const read = await commands.read(observationContext, {
      scope,
      recordKind: 'review_condition',
      revisionId: condition.revision.id,
    })
    expect(read).toMatchObject({ judgement: 'matched' })
    const changed = await commands.revise(observationContext, {
      scope,
      fields: { ...fields, condition: { ...fields.condition, unit: 'gpu_hour' } },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    expect(
      await commands.read(observationContext, {
        scope,
        recordKind: 'review_condition',
        revisionId: changed.revision.id,
      }),
    ).toMatchObject({ judgement: 'undetermined' })
    expect(
      (await f.database.client.query('select id from observation_revisions')).rows,
    ).toHaveLength(before + 1)
    expect(
      (
        await f.database.client.query(
          "select id from observation_revisions where record_kind='review_signal'",
        )
      ).rows,
    ).toHaveLength(0)
  })
})
