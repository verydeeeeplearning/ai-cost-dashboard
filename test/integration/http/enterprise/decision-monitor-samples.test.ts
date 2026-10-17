import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createDecisionFollowupSqlFixture } from '../../../support/decision-followup-sql'
import { callRoute } from '../../../support/http'
import { Observations } from '@/application/enterprise/use-cases/observations'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
import { FixedSyntheticDecisionMonitorFeed } from '@/infrastructure/enterprise/synthetic-decision-monitor-feed'
import { decisionMonitorPolicyHash } from '@/infrastructure/db/repositories/decision-monitor-store'
import { createDecisionMonitorRegistrationRoute } from '@/infrastructure/http/routes/enterprise-decision-monitors-api'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { decisionWorkSignalHash } from '@/infrastructure/persistence/decision-work-signal-schema'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'

describe('고정 comparison의 실제 SQL monitor 소비', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionFollowupSqlFixture>> | undefined
  afterEach(async () => {
    await fixture?.close()
  })
  it('합성 feed 정상 등록 후 같은 transaction에서 실제 관측시각으로 작업을 저장하고 재수집으로 정상 기간을 늘리지 않습니다', async () => {
    let monitor: DecisionMonitorSpecification | undefined
    fixture = await createDecisionFollowupSqlFixture({
      monitorSamplesEnabled: true,
      beforeComparison: async ({ f, unitOfWork, costs, measurements, services }) => {
        const create = services.comparisons.create.bind(services.comparisons)
        services.comparisons.create = async (...args) => {
          try {
            return await create(...args)
          } catch (error) {
            const cause = (
              error as {
                cause?: { message?: string; code?: string; constraint?: string; where?: string }
              }
            ).cause
            console.error(
              'monitor SQL 진단',
              JSON.stringify(
                cause
                  ? {
                      message: cause.message,
                      code: cause.code,
                      constraint: cause.constraint,
                      where: cause.where,
                    }
                  : { name: (error as Error).name },
              ),
            )
            throw error
          }
        }
        const deps = {
          ...f.deps,
          unitOfWork,
          services,
          idempotency: { ...f.deps.idempotency, unitOfWork },
        }
        const condition = await new Observations(deps).revise(f.getContext(), {
          scope: f.scope,
          expectedRevisionId: null,
          expectedGeneration: 0,
          fields: {
            recordKind: 'review_condition',
            serviceId: f.serviceId,
            targetRevisionId: f.evaluationRunId,
            condition: {
              kind: 'metric',
              metric: 'cost_delta',
              unit: costs.actual.boundary.reportingCurrency,
              period: costs.actual.boundary.period,
              operator: 'lt',
              threshold: '0',
            },
          },
        })
        if (
          condition.revision.recordKind !== 'review_condition' ||
          condition.revision.condition.kind !== 'metric'
        )
          throw new Error('metric condition required')
        const draft: DecisionMonitorSpecification = {
          ...f.scope,
          id: randomUUID(),
          serviceId: f.serviceId,
          targetRevisionId: f.evaluationRunId,
          conditionRevisionId: condition.revision.id,
          conditionPayloadHash: condition.revision.payloadHash,
          causeType: 'cost_change',
          condition: condition.revision.condition,
          majorCondition: null,
          policy: {
            revisionId: condition.revision.id,
            payloadHash: '0'.repeat(64),
            version: 'decision-work-signal/3',
            clearAfterMs: 86400000,
            reopenAfterMs: 86400000,
            maxNormalGapMs: 21600000,
          },
          cohort: {
            populationId: measurements.populationId,
            cohortId: measurements.cohortId,
            definitionRevisionIds: [measurements.definition.id],
            basis: 'cohort_complete',
          },
        }
        monitor = {
          ...draft,
          policy: { ...draft.policy, payloadHash: decisionMonitorPolicyHash(draft) },
        }
        const feed = new FixedSyntheticDecisionMonitorFeed([
          { feedId: 'company/monitor-policy/1', specifications: [monitor] },
        ])
        const route = createDecisionMonitorRegistrationRoute({ ...deps, monitorFeed: feed }),
          path = `/api/organizations/${f.scope.organizationId}/enterprise/decision-monitors/register`,
          params = { organizationId: f.scope.organizationId },
          body = { dataMode: 'demo', feedId: 'company/monitor-policy/1' },
          key = randomUUID()
        const response = await callRoute(route, f.f.request(path, 'POST', body, key), params)
        expect(response.status, JSON.stringify(response.body)).toBe(200)
        expect((await callRoute(route, f.f.request(path, 'POST', body, key), params)).body).toEqual(
          response.body,
        )
        expect(
          (
            await callRoute(
              route,
              f.f.request(
                path,
                'POST',
                { ...body, cohort: { populationId: 'forged' } },
                randomUUID(),
              ),
              params,
            )
          ).status,
        ).toBe(400)
      },
    })
    const { f, unitOfWork, comparison } = fixture
    const sample = comparison.samples.find((s) => s.metric === 'cost_delta')!
    expect(sample.status).toBe('calculated')
    const stored = await unitOfWork.readSnapshot((tx) => tx.workSignals!.list(f.scope, 99))
    expect(stored).toHaveLength(1)
    const signal = stored[0]!
    expect(signal.version).toBe(3)
    expect(signal.monitorId).toBe(monitor!.id)
    expect(signal.occurrence.lastSample.observedAt).toBe(sample.observedAt)
    expect(signal.occurrence.openedAt).toBe(sample.observedAt)
    expect(signal.occurrence.lastSample.observedAt).not.toBe(comparison.createdAt)
    expect(signal.sampleBindings).toContainEqual({
      comparisonId: comparison.id,
      comparisonHash: comparison.payloadHash,
      metric: 'cost_delta',
      economicSampleKey: sample.economicSampleKey,
      observedAt: sample.observedAt,
    })
    const receipts = await f.f.database.client.query(
      'select * from enterprise_decision_monitor_samples',
    )
    expect(receipts.rows).toHaveLength(1)
    const replayed = await callRoute(
      fixture.routes.createComparison,
      f.f.request(
        fixture.base + '/followup-comparisons',
        'POST',
        { ...fixture.comparisonBody, producerEventKey: 'same-actual-new-comparison' },
        randomUUID(),
      ),
      fixture.params,
    )
    expect(replayed.status, JSON.stringify(replayed.body)).toBe(201)
    expect(await unitOfWork.readSnapshot((tx) => tx.workSignals!.list(f.scope, 99))).toEqual(stored)
    expect(
      (await f.f.database.client.query('select * from enterprise_decision_monitor_samples')).rows,
    ).toHaveLength(1)
    const items = new ManageDecisionWorkItems({ ...f.deps, unitOfWork })
    expect(
      (await items.read(f.getContext(), { scope: f.scope, workItemId: signal.workItemId })).item
        .sourcesVisibility,
    ).toBe('complete')
    const signals = new ManageDecisionWorkSignals({ ...f.deps, unitOfWork })
    const deferred = await signals.defer(f.getContext(), {
      scope: f.scope,
      workItemId: signal.workItemId,
      expectedRevisionId: signal.workflowRevisionId,
      expectedGeneration: signal.generation,
      deferUntil: new Date(f.getContext().now.getTime() + 3600000).toISOString(),
      commandId: randomUUID(),
    })
    expect(deferred.version).toBe(3)
    expect(deferred.sampleBindings).toEqual(signal.sampleBindings)
    expect(deferred.occurrence.status).toBe('deferred')
    const beforeForge = (
      await f.f.database.client.query('select count(*)::int n from enterprise_workflow_revisions')
    ).rows
    await expect(
      unitOfWork.writeSnapshot(async (tx) => {
        const current = (await tx.workflow!.getRevision(
          f.scope,
          deferred.workflowRevisionId,
        )) as Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
        const unsigned = {
          ...current,
          id: randomUUID(),
          parentRevisionId: current.id,
          revisionNo: current.revisionNo + 1,
        }
        const revision = {
          ...unsigned,
          payloadHash: await enterpriseRevisionHash(unsigned, f.deps.hasher),
        }
        expect(
          await tx.workflow!.appendRevision(f.scope, {
            revision,
            expectedRevisionId: current.id,
            expectedGeneration: current.revisionNo,
          }),
        ).toBe(true)
        const forgedAt = new Date(Date.parse(sample.observedAt!) + 86400000).toISOString()
        const unsignedSignal = {
          ...deferred,
          workflowRevisionId: revision.id,
          generation: revision.revisionNo,
          occurrence: {
            ...deferred.occurrence,
            lastSample: { ...deferred.occurrence.lastSample, observedAt: forgedAt },
          },
          sampleBindings: deferred.sampleBindings!.map((b) => ({ ...b, observedAt: forgedAt })),
          transition: 'merge' as const,
          commandId: null,
          commandHash: null,
          notify: false,
          payloadHash: '0'.repeat(64),
        }
        await tx.workSignals!.append({
          ...unsignedSignal,
          payloadHash: decisionWorkSignalHash(unsignedSignal),
        })
      }),
    ).rejects.toMatchObject({ cause: { message: 'exact comparison sample required' } })
    expect(
      (await f.f.database.client.query('select count(*)::int n from enterprise_workflow_revisions'))
        .rows,
    ).toEqual(beforeForge)
    const secondCondition = await new Observations({ ...f.deps, unitOfWork }).revise(
      f.getContext(),
      {
        scope: f.scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_condition',
          serviceId: f.serviceId,
          targetRevisionId: f.evaluationRunId,
          condition: { ...monitor!.condition, threshold: '1' },
        },
      },
    )
    if (
      secondCondition.revision.recordKind !== 'review_condition' ||
      secondCondition.revision.condition.kind !== 'metric'
    )
      throw new Error('metric condition required')
    const secondDraft = {
      ...monitor!,
      id: randomUUID(),
      conditionRevisionId: secondCondition.revision.id,
      conditionPayloadHash: secondCondition.revision.payloadHash,
      condition: secondCondition.revision.condition,
      policy: {
        ...monitor!.policy,
        revisionId: secondCondition.revision.id,
        payloadHash: '0'.repeat(64),
      },
    }
    const second = {
      ...secondDraft,
      policy: { ...secondDraft.policy, payloadHash: decisionMonitorPolicyHash(secondDraft) },
    }
    const registerSecond = createDecisionMonitorRegistrationRoute({
      ...fixture.deps,
      monitorFeed: new FixedSyntheticDecisionMonitorFeed([
        { feedId: 'company/monitor-policy/2', specifications: [second] },
      ]),
    })
    expect(
      (
        await callRoute(
          registerSecond,
          f.f.request(
            `/api/organizations/${f.scope.organizationId}/enterprise/decision-monitors/register`,
            'POST',
            { dataMode: 'demo', feedId: 'company/monitor-policy/2' },
            randomUUID(),
          ),
          { organizationId: f.scope.organizationId },
        )
      ).status,
    ).toBe(200)
    await f.f.database.client.query(
      "create function reject_monitor_capture_audit() returns trigger language plpgsql as $$begin if NEW.action='enterprise.work_signal_changed' then raise exception 'monitor audit rejected';end if;return NEW;end$$",
    )
    await f.f.database.client.query(
      'create trigger reject_monitor_capture_audit before insert on audit_events for each row execute function reject_monitor_capture_audit()',
    )
    const countAtomic = async () =>
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_decision_followup_comparisons) comparisons,(select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits,(select count(*) from enterprise_decision_monitor_samples) receipts',
        )
      ).rows
    const beforeAtomic = await countAtomic(),
      retryKey = randomUUID(),
      retryBody = { ...fixture.comparisonBody, producerEventKey: 'atomic-monitor-retry' }
    expect(
      (
        await callRoute(
          fixture.routes.createComparison,
          f.f.request(fixture.base + '/followup-comparisons', 'POST', retryBody, retryKey),
          fixture.params,
        )
      ).status,
    ).toBe(500)
    expect(await countAtomic()).toEqual(beforeAtomic)
    await f.f.database.client.query('drop trigger reject_monitor_capture_audit on audit_events')
    expect(
      (
        await callRoute(
          fixture.routes.createComparison,
          f.f.request(fixture.base + '/followup-comparisons', 'POST', retryBody, retryKey),
          fixture.params,
        )
      ).status,
    ).toBe(201)
    expect(
      (await f.f.database.client.query('select * from enterprise_decision_monitor_samples')).rows,
    ).toHaveLength(2)
    const priorCount = (
      await f.f.database.client.query('select count(*)::int n from enterprise_workflow_revisions')
    ).rows
    await expect(
      f.f.database.client.query('delete from enterprise_decision_monitor_samples'),
    ).rejects.toThrow()
    expect(
      (await f.f.database.client.query('select count(*)::int n from enterprise_workflow_revisions'))
        .rows,
    ).toEqual(priorCount)
    const review = new ReviewEnterpriseSourceRights({
      uow: { run: f.evidenceUnitOfWork.run.bind(f.evidenceUnitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    await review.execute(
      f.getContext().actor,
      { ...f.scope, scope: 'organization' },
      f.rightsSourceRevisionId,
      {
        ...f.planning.privateRights,
        permissions: { ...f.planning.privateRights.permissions, read: 'denied', process: 'denied' },
      },
      { revisionId: f.planning.privateRights.id, generation: 1 },
    )
    const beforeDenied = (
      await f.f.database.client.query(
        'select (select count(*) from enterprise_decision_followup_comparisons) comparisons,(select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
      )
    ).rows
    const denied = await callRoute(
      fixture.routes.createComparison,
      f.f.request(
        fixture.base + '/followup-comparisons',
        'POST',
        { ...fixture.comparisonBody, producerEventKey: 'revoked-actual-source' },
        randomUUID(),
      ),
      fixture.params,
    )
    expect(denied.status, JSON.stringify(denied.body)).toBe(422)
    expect(
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_decision_followup_comparisons) comparisons,(select count(*) from enterprise_workflow_revisions) works,(select count(*) from audit_events) audits',
        )
      ).rows,
    ).toEqual(beforeDenied)
    await expect(
      signals.read(f.getContext(), { scope: f.scope, workItemId: signal.workItemId }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
  }, 120000)
})
