import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { createProjectHttpFixture } from '../../../support/project-http'
import { createTokenSupplyChainDemoJourney } from '../../../support/token-supply-chain-demo-journey'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { ManageDecisionReview } from '@/application/enterprise/use-cases/manage-decision-review'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { createDecisionHomeRoute } from '@/infrastructure/http/routes/enterprise-decision-home-api'
import { DrizzleDecisionWorkItemReader } from '@/infrastructure/db/repositories/decision-work-item-reader'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import * as supplyChainEvaluationSchema from '@/infrastructure/persistence/supply-chain-evaluation-schema'
import * as supplyChainEngineRegistry from '@/infrastructure/enterprise/supply-chain-engine-registry'

describe('실제 근거 배치가 적용된 검토 홈의 권리 변경', () => {
  let fixture: Awaited<ReturnType<typeof createProjectHttpFixture>> | undefined
  afterEach(async () => {
    vi.restoreAllMocks()
    await fixture?.database.close()
  })
  it('준비된 원천의 현재 권리를 회수해도 기존 제한·집계·페이지·fingerprint 결과와 같습니다', async () => {
    let recording = false
    const queries: string[] = []
    fixture = await createProjectHttpFixture((query) => {
      if (recording) queries.push(query)
    })
    const requestAt = new Date('2026-10-15T02:00:00Z')
    const journey = await createTokenSupplyChainDemoJourney({ requestAt, projectFixture: fixture })
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const deps = {
      ...journey.enterpriseDependencies,
      unitOfWork: journey.observationUnitOfWork,
      requestNow: () => requestAt,
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    }
    const actor = await fixture.deps.currentActor.current()
    const reviews = new ManageDecisionReview({
      ...deps,
      decisions: new EnterpriseDecisions(journey.enterpriseDependencies),
    })
    for (const item of journey.cases)
      await reviews.create(
        { actor, requestId: randomUUID(), now: requestAt },
        {
          scope,
          caseId: item.caseId,
          contractVersion: 'token-supply-chain/1',
          evaluationRunId: item.frozen.id,
          evaluationFingerprint: item.frozen.document.fingerprint,
          ownerRole: 'admin',
          assigneeUserId: USER_ID,
          initialState: 'submitted',
          supersedes: null,
          reason: '합성 배치 권리 변경 시험입니다.',
        },
      )
    const route = createDecisionHomeRoute(deps)
    const read = (limit = 25, cursor?: string, selectedRoute = route) =>
      callRoute(
        selectedRoute,
        fixture!.request(
          `/api/organizations/${ORG_ID}/enterprise/views/decision-home?dataMode=demo&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        ),
        { organizationId: ORG_ID },
      )
    const legacy = async (limit = 25, cursor?: string, selectedRoute = route) => {
      const prepare = vi
        .spyOn(DrizzleDecisionWorkItemReader.prototype, 'prepareListReferences')
        .mockResolvedValue(undefined)
      try {
        return await read(limit, cursor, selectedRoute)
      } finally {
        prepare.mockRestore()
      }
    }
    const expected = await legacy()
    expect(expected.status).toBe(200)
    const supplyChainEvaluationParse = vi.spyOn(
      supplyChainEvaluationSchema,
      'parseSupplyChainEvaluation',
    )
    const supplyChainArtifactReproduction = vi.spyOn(
      supplyChainEngineRegistry,
      'reproduceSupplyChainAtArtifact',
    )
    recording = true
    const before = await read()
    expect(before.body).toEqual(expected.body)
    // CSV 파서와 별개로 고정 평가 3개를 각 RO snapshot에서 한 번씩 해석합니다.
    expect.soft(supplyChainEvaluationParse).toHaveBeenCalledTimes(journey.cases.length * 2)
    expect.soft(supplyChainArtifactReproduction).toHaveBeenCalledTimes(journey.cases.length * 2)
    supplyChainEvaluationParse.mockRestore()
    supplyChainArtifactReproduction.mockRestore()
    expect(
      queries.filter((q) => /enterprise_evidence_source_revisions.*\bin\s*\(/i.test(q)),
    ).toHaveLength(2)
    const page = await read(1)
    expect(page.status).toBe(200)
    expect(page.body).toEqual((await legacy(1)).body)
    const first = before.body as DecisionHomeDto
    const cursor = (page.body as DecisionHomeDto).workItems.nextCursor!
    expect(cursor).not.toBeNull()
    recording = false

    const offPage = first.workItems.items.at(-1)!
    expect(offPage.workItemId).not.toBe(
      (page.body as DecisionHomeDto).workItems.items[0]!.workItemId,
    )
    const caseId = first.caseLinks[offPage.workItemId]!.caseId
    const caseRevisionId = journey.cases.find((item) => item.caseId === caseId)!.caseRevisionId
    const dialect = new PgDialect()
    let injected = 0
    const database = new Proxy(fixture.database.db as unknown as PlatformDatabase, {
      get(target, name) {
        if (name === 'transaction')
          return (work: (tx: PlatformDatabase) => Promise<unknown>) =>
            target.transaction((transaction) =>
              work(
                new Proxy(transaction as unknown as PlatformDatabase, {
                  get(tx, property) {
                    if (property === 'execute')
                      return async (statement: SQL) => {
                        const result = await tx.execute(statement)
                        if (
                          !/\bfrom\s+"?enterprise_decision_case_revisions"?\b/i.test(
                            dialect.sqlToQuery(statement).sql,
                          )
                        )
                          return result
                        return {
                          ...result,
                          rows: result.rows.map((row) => {
                            if (row.id !== caseRevisionId) return row
                            injected++
                            return {
                              ...row,
                              payload: {
                                ...(row.payload as Record<string, unknown>),
                                name: '응답에서만 손상된 페이지 밖 안건',
                              },
                            }
                          }),
                        }
                      }
                    const value = Reflect.get(tx, property, tx)
                    return typeof value === 'function' ? value.bind(tx) : value
                  },
                }),
              ),
            )
        const value = Reflect.get(target, name, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const faultRoute = createDecisionHomeRoute({
      ...deps,
      unitOfWork: new DrizzleEnterpriseObservationUnitOfWork(database, {
        ...journey.enterpriseDependencies,
        decisions: new EnterpriseDecisions(journey.enterpriseDependencies),
      }),
    })
    // 실제 불변 DB는 건드리지 않고 페이지 밖 자료의 읽기 응답만 손상시킵니다.
    const legacyFault = await legacy(1, undefined, faultRoute)
    expect(injected).toBeGreaterThan(0)
    injected = 0
    const batchFault = await read(1, undefined, faultRoute)
    expect(injected).toBeGreaterThan(0)
    expect(batchFault.status).toBe(legacyFault.status)
    expect(batchFault.status).toBe(500)
    expect(legacyFault.body).toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(batchFault.body).toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect((await read()).body).toEqual(before.body)

    const bindingRows = await fixture.database.client.query<{
      payload: { workloadResultBindings?: { sourceRevisionId: string }[] }
    }>(
      'select payload from enterprise_decision_alternative_revisions where organization_id=$1 and data_mode=$2 and case_revision_id=$3',
      [ORG_ID, 'demo', journey.cases[0]!.caseRevisionId],
    )
    const sourceId = bindingRows.rows.flatMap((row) => row.payload.workloadResultBindings ?? [])[0]!
      .sourceRevisionId
    const context = { scope: 'organization' as const, ...scope }
    await fixture.database.db.transaction(async (tx) => {
      const repo = new DrizzleEnterpriseEvidenceRepository(tx as unknown as PlatformDatabase, true)
      const control = (await repo.getSourceControl(context, sourceId))!
      const state = (await repo.getSourceState(context, control.currentStateRevisionId!))!
      expect(
        await repo.saveSourceState(context, {
          revision: fixedEvidenceRevision({
            ...state,
            id: randomUUID(),
            revisionNo: state.revisionNo + 1,
            parentRevisionId: state.id,
            state: 'access_restricted',
            reasonCode: 'SYNTHETIC_READ_REVOKED',
            createdAt: requestAt.toISOString(),
            createdBy: USER_ID,
          }),
          expectedRevisionId: state.id,
          expectedGeneration: state.revisionNo,
        }),
      ).toBe(true)
    })
    const expectedRestricted = await legacy()
    queries.length = 0
    recording = true
    const restricted = await read()
    expect(restricted.status).toBe(200)
    expect(restricted.body).toEqual(expectedRestricted.body)
    expect(
      queries.filter((q) => /enterprise_evidence_source_revisions.*\bin\s*\(/i.test(q)),
    ).toHaveLength(2)
    const after = restricted.body as DecisionHomeDto
    expect(after.workItems.summary).toEqual(first.workItems.summary)
    expect(after.workItems.fingerprint).not.toBe(first.workItems.fingerprint)
    const hidden = after.workItems.items.filter((item) => item.sourcesVisibility !== 'complete')
    expect(hidden.length).toBeGreaterThan(0)
    for (const item of hidden) {
      expect(item.targetRevisionId).toBeNull()
      expect(after.caseLinks[item.workItemId]).toBeUndefined()
    }
    const stale = await read(1, cursor)
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ code: 'FINGERPRINT_CHANGED' })

    recording = false
    const nativeCase = journey.cases[1]!
    const target =
      nativeCase.frozen.document.inputManifest.input.canonicalInput.caseRevision.targets[0]
    if (target?.type !== 'service') throw new Error('같은 service의 고정 대상이 필요합니다.')
    const observations = new Observations(deps)
    const requestContext = { actor, requestId: randomUUID(), now: requestAt }
    const condition = await observations.revise(requestContext, {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId: target.serviceId,
        targetRevisionId: target.serviceRevisionId,
        condition: { kind: 'deadline', dueAt: new Date(requestAt.getTime() - 1000).toISOString() },
      },
    })
    for (const evaluation of [nativeCase.frozen.id, null])
      await observations.revise(requestContext, {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_signal',
          serviceId: target.serviceId,
          conditionRevisionId: condition.revision.id,
          targetRevisionId: target.serviceRevisionId,
          state: 'open',
          newEvaluationRunId: evaluation,
          causeKey: evaluation ? 'evaluation-source' : 'visible-source',
          syntheticDependency: true,
        },
      })
    const nativeBindings = await fixture.database.client.query<{
      payload: { workloadResultBindings?: { sourceRevisionId: string }[] }
    }>(
      'select payload from enterprise_decision_alternative_revisions where organization_id=$1 and data_mode=$2 and case_revision_id=$3',
      [ORG_ID, 'demo', nativeCase.caseRevisionId],
    )
    const nativeSource = nativeBindings.rows.flatMap(
      (row) => row.payload.workloadResultBindings ?? [],
    )[0]!.sourceRevisionId
    const changeRights = async (
      permissions: Partial<EnterpriseSourceRightsRevision['permissions']>,
    ) =>
      fixture!.database.db.transaction(async (tx) => {
        const repo = new DrizzleEnterpriseEvidenceRepository(
          tx as unknown as PlatformDatabase,
          true,
        )
        const control = (await repo.getSourceControl(context, nativeSource))!
        const rights = (await repo.getRightsRevision(context, control.currentRightsRevisionId!))!
        const revision = fixedEvidenceRevision({
          ...rights,
          id: randomUUID(),
          revisionNo: rights.revisionNo + 1,
          parentRevisionId: rights.id,
          permissions: { ...rights.permissions, ...permissions },
          checkedAt: requestAt.toISOString(),
          createdAt: requestAt.toISOString(),
          createdBy: USER_ID,
        })
        expect(
          await repo.saveRightsRevision(context, {
            revision,
            expectedRevisionId: rights.id,
            expectedGeneration: control.rightsGeneration,
          }),
        ).toBe(true)
        return revision
      })
    const matched = async () => {
      recording = false
      const expected = await legacy()
      queries.length = 0
      recording = true
      const actual = await read()
      recording = false
      expect(actual.status).toBe(200)
      expect(actual.body).toEqual(expected.body)
      expect(
        queries.filter((query) => /enterprise_evidence_source_revisions.*\bin\s*\(/i.test(query)),
      ).toHaveLength(2)
      return actual.body as DecisionHomeDto
    }
    const nativeBefore = await matched()
    const nativeItem = nativeBefore.workItems.items.find(
      (item) => item.managementKind === 'work_item' && item.serviceId === target.serviceId,
    )!
    expect(nativeItem.sources).toHaveLength(2)
    expect(nativeItem.sourcesVisibility).toBe('complete')
    expect(nativeItem.canManage).toBe(true)
    const nativePage = await read(1)
    expect(nativePage.body).toEqual((await legacy(1)).body)
    const nativeCursor = (nativePage.body as DecisionHomeDto).workItems.nextCursor!
    expect(nativeCursor).not.toBeNull()

    const processDenied = await changeRights({
      read: 'allowed',
      process: 'denied',
    })
    expect(processDenied.permissions.internal_report).toBe('allowed')
    const readable = await matched()
    const readableItem = readable.workItems.items.find(
      (item) => item.workItemId === nativeItem.workItemId,
    )!
    expect(readableItem.sourcesVisibility).toBe('complete')
    expect(readableItem.sources).toHaveLength(2)
    expect(readableItem.title).toBe(nativeItem.title)
    expect(readableItem.canManage).toBe(false)
    expect(readable.workItems.summary).toEqual(nativeBefore.workItems.summary)
    expect(readable.workItems.fingerprint).not.toBe(nativeBefore.workItems.fingerprint)

    const readDenied = await changeRights({ read: 'denied' })
    expect(readDenied.parentRevisionId).toBe(processDenied.id)
    expect(readDenied.revisionNo).toBe(processDenied.revisionNo + 1)
    const partialHome = await matched()
    const partial = partialHome.workItems.items.find(
      (item) => item.workItemId === nativeItem.workItemId,
    )!
    expect(partial.sourcesVisibility).toBe('partial')
    expect(partial.sources).toHaveLength(1)
    expect(partial.sources[0]!.newEvaluationRunId).toBeNull()
    expect(partial.title).toBe('자료 접근이 제한된 작업')
    expect(partial.occurrence).toBeNull()
    expect(partial.canManage).toBe(false)
    expect(partial.priority.reasonCodes).not.toContain('POLICY_RISK')
    expect(partialHome.caseLinks[partial.workItemId]).toBeUndefined()
    expect(partialHome.workItems.summary).toEqual(nativeBefore.workItems.summary)
    expect(partialHome.workItems.fingerprint).not.toBe(readable.workItems.fingerprint)
    const partialPage = await read(1)
    expect(partialPage.body).toEqual((await legacy(1)).body)
    const partialStale = await read(1, nativeCursor)
    const legacyStale = await legacy(1, nativeCursor)
    expect(partialStale.status).toBe(legacyStale.status)
    expect(partialStale.status).toBe(409)
    expect(partialStale.body).toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  }, 120000)
})
