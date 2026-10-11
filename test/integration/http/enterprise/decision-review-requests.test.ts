import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { createDecisionReviewRoutes } from '@/infrastructure/http/routes/enterprise-decision-review-api'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ManageDecisionReview } from '@/application/enterprise/use-cases/manage-decision-review'
import { PlatformError } from '@/application/platform/platform-errors'
import { callRoute } from '../../../support/http'
import { USER_ID, SECOND_USER_ID } from '../../../support/platform-db'
import type { DecisionReviewRequestView } from '@/application/enterprise/dtos/decision-review-request'
describe('고정 평가의 검토 요청 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('draft·제출·검토를 불변 저장하고 CAS·재전송·현재권리와 감사 rollback을 확인합니다', async () => {
    f = await createWorkSignalFixture('service')
    const scope = f.bootstrap.scope,
      caseId = f.bootstrap.caseId,
      run = f.bootstrap.evaluationRunId,
      routes = createDecisionReviewRoutes(f.deps),
      base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/review-requests`,
      params = { organizationId: scope.organizationId, caseId }
    const fixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, run),
    )
    const fields = {
      dataMode: 'demo',
      evaluationRunId: run,
      evaluationFingerprint: fixed!.document.fingerprint,
      ownerRole: 'admin',
      assigneeUserId: USER_ID,
      reason: '합성 시연 평가 검토',
      initialState: 'draft',
      supersedes: null,
    }
    const counts = async () =>
      (
        await f!.f.database.client.query<{ revisions: number; audits: number; decisions: number }>(
          'select (select count(*)::int from enterprise_workflow_revisions) revisions,(select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_decision_records) decisions',
        )
      ).rows[0]!
    expect(
      (
        await callRoute(
          routes.create,
          f.f.request(
            base,
            'POST',
            { ...fields, actor: { userId: USER_ID }, amount: '1' },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.create,
          f.f.request(base, 'POST', { ...fields, evaluationRunId: randomUUID() }, randomUUID()),
          params,
        )
      ).status,
    ).toBe(404)
    const createKey = randomUUID(),
      created = await callRoute(routes.create, f.f.request(base, 'POST', fields, createKey), params)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    let view = created.body as DecisionReviewRequestView
    expect(view.item.state).toBe('draft')
    expect(view.item.workItemId).toBeNull()
    expect(view.item.availableTransitions).toContain('submitted')
    const beforeReplay = await counts()
    expect(
      (await callRoute(routes.create, f.f.request(base, 'POST', fields, createKey), params)).body,
    ).toEqual(view)
    expect(await counts()).toEqual(beforeReplay)
    const path = `${base}/${view.item.requestId}`,
      itemParams = { ...params, requestId: view.item.requestId }
    const transition = async (state: string, key = randomUUID(), extra = {}) =>
      callRoute(
        routes.transition,
        f!.f.request(
          path + '/transitions',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: view.item.revisionId,
            expectedGeneration: view.item.generation,
            state,
            reason: '고정 평가 검토 사건',
            supersededRequestExpectedHead: null,
            ...extra,
          },
          key,
        ),
        itemParams,
      )
    const old = view,
      submitKey = randomUUID(),
      submitted = await transition('submitted', submitKey)
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200)
    view = submitted.body as DecisionReviewRequestView
    expect(view.item.workItemId).not.toBeNull()
    expect(view.item.availableTransitions).toContain('reviewed')
    const work = await f.unitOfWork.readSnapshot(async (tx) => {
      const identity = await tx.workflow!.getById(scope, view.item.workItemId!)
      return tx.workflow!.getRevision(scope, identity!.currentRevisionId!)
    })
    expect(work).toMatchObject({
      kind: 'work_item',
      caseRevisionId: fixed!.caseRevisionId,
      evaluationRunId: run,
      fields: { state: 'open', ownerRole: 'admin', assigneeUserId: USER_ID },
    })
    const workRoutes = createDecisionWorkItemRoutes(f.deps),
      workBase = `/api/organizations/${scope.organizationId}/enterprise/work-items`,
      workParams = { organizationId: scope.organizationId, workItemId: view.item.workItemId! }
    const workRead = await callRoute(
      workRoutes.read,
      f.f.request(`${workBase}/${view.item.workItemId}?dataMode=demo`),
      workParams,
    )
    expect(workRead.status, JSON.stringify(workRead.body)).toBe(200)
    expect(workRead.body).toMatchObject({
      item: {
        managementKind: 'review_request',
        canManage: false,
        serviceId: f.serviceId,
        targetRevisionId: run,
      },
    })
    const workList = await callRoute(workRoutes.list, f.f.request(`${workBase}?dataMode=demo`), {
      organizationId: scope.organizationId,
    })
    expect(workList.body).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          workItemId: view.item.workItemId,
          managementKind: 'review_request',
          canManage: false,
        }),
      ]),
    })
    const protectedBefore = await counts()
    expect(
      (
        await callRoute(
          workRoutes.manage,
          f.f.request(
            `${workBase}/${view.item.workItemId}/manage`,
            'POST',
            {
              dataMode: 'demo',
              expectedRevisionId: work!.id,
              expectedGeneration: work!.revisionNo,
              reason: '검토 작업 우회 변경',
              command: { kind: 'state', state: 'resolved' },
            },
            randomUUID(),
          ),
          workParams,
        )
      ).status,
    ).toBe(403)
    await expect(
      f.unitOfWork.writeSnapshot((tx) =>
        new ManageDecisionWorkItems(f!.deps).authorizeReplay(
          f!.getContext(),
          { scope, workItemId: view.item.workItemId! },
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await counts()).toEqual(protectedBefore)
    expect(
      (
        await transition('reviewed', randomUUID(), {
          expectedRevisionId: old.item.revisionId,
          expectedGeneration: old.item.generation,
        })
      ).status,
    ).toBe(409)
    await f.f.database.client.query(
      "create function reject_review_audit() returns trigger language plpgsql as $$begin if NEW.action='enterprise.review_request_changed' then raise exception 'review audit rejected';end if;return NEW;end$$",
    )
    await f.f.database.client.query(
      'create trigger reject_review_audit before insert on audit_events for each row execute function reject_review_audit()',
    )
    const beforeFailure = await counts()
    expect((await transition('reviewed')).status).toBe(500)
    expect(await counts()).toEqual(beforeFailure)
    await f.f.database.client.query('drop trigger reject_review_audit on audit_events')
    const reviewed = await transition('reviewed')
    expect(reviewed.status, JSON.stringify(reviewed.body)).toBe(200)
    view = reviewed.body as DecisionReviewRequestView
    expect(view.item.reviewedMeans).toBe('review_only')
    expect(view.item.availableTransitions).toEqual([])
    expect((await transition('submitted')).status).toBe(409)
    const readonlyBefore = await counts()
    const read = await callRoute(routes.read, f.f.request(path + '?dataMode=demo'), itemParams)
    expect(read.status).toBe(200)
    expect(await counts()).toEqual(readonlyBefore)
    expect((await counts()).decisions).toBe(beforeReplay.decisions)
    const list = await callRoute(
      routes.list,
      f.f.request(base + `?dataMode=demo&evaluationRunId=${run}`),
      params,
    )
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    expect(list.body).toMatchObject({
      canCreate: true,
      items: [{ requestId: view.item.requestId, state: 'reviewed' }],
    })
    const authorActor = f.context.actor
    const another = await callRoute(
      routes.create,
      f.f.request(
        base,
        'POST',
        {
          ...fields,
          ownerRole: 'editor',
          assigneeUserId: SECOND_USER_ID,
          initialState: 'submitted',
        },
        randomUUID(),
      ),
      params,
    )
    expect(another.status, JSON.stringify(another.body)).toBe(201)
    let current = another.body as DecisionReviewRequestView
    const currentParams = { ...params, requestId: current.item.requestId }
    const currentPath = `${base}/${current.item.requestId}`
    const currentTransition = (state: string, extra = {}, key = randomUUID()) =>
      callRoute(
        routes.transition,
        f!.f.request(
          currentPath + '/transitions',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: current.item.revisionId,
            expectedGeneration: current.item.generation,
            state,
            reason: '수정 검토 사건',
            supersededRequestExpectedHead: null,
            ...extra,
          },
          key,
        ),
        currentParams,
      )
    const assignment = (ownerRole: string, assigneeUserId: string | null, key = randomUUID()) =>
      callRoute(
        routes.assign,
        f!.f.request(
          currentPath + '/assignments',
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: current.item.revisionId,
            expectedGeneration: current.item.generation,
            ownerRole,
            assigneeUserId,
            reason: '담당자 변경',
          },
          key,
        ),
        currentParams,
      )
    expect(current.item.availableTransitions).not.toContain('reviewed')
    expect((await currentTransition('reviewed')).status).toBe(403)
    const invalidAssignment = await assignment('admin', SECOND_USER_ID)
    expect(invalidAssignment.status).toBe(409)
    expect(invalidAssignment.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    await f.f.role('editor')
    expect(
      (await callRoute(routes.read, f.f.request(currentPath + '?dataMode=demo'), currentParams))
        .status,
    ).toBe(403)
    // 합성 청구·품질 원천을 읽을 권한도 갖추되 요청 작성자·관리자 권한은 부여하지 않습니다.
    await f.f.database.client.query(
      "update memberships set roles=array['editor','budget_approver'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, SECOND_USER_ID],
    )
    const reviewerRead = await callRoute(
      routes.read,
      f.f.request(currentPath + '?dataMode=demo'),
      currentParams,
    )
    expect(reviewerRead.body).toMatchObject({
      item: {
        canAssign: false,
        nextActionOwner: { kind: 'reviewer', userId: SECOND_USER_ID },
        availableTransitions: ['changes_requested', 'reviewed', 'rejected'],
      },
    })
    expect((await assignment('editor', null)).status).toBe(403)
    const changed = await currentTransition('changes_requested')
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    current = changed.body as DecisionReviewRequestView
    expect(current.item.nextActionOwner).toEqual({ kind: 'author', userId: USER_ID, role: 'admin' })
    const changedWork = await f.unitOfWork.readSnapshot(async (tx) => {
      const identity = await tx.workflow!.getById(scope, current.item.workItemId!)
      return tx.workflow!.getRevision(scope, identity!.currentRevisionId!)
    })
    expect(changedWork).toMatchObject({
      fields: { state: 'waiting', deferUntil: null, assigneeUserId: USER_ID, ownerRole: 'admin' },
    })
    f.f.setActor(authorActor)
    expect((await currentTransition('submitted')).status).toBe(409)
    const frozen = await callRoute(
      f.autoRoutes.decisionWorkflowAutomaticFreeze,
      f.f.request(
        `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/evaluations/workflow/automatic`,
        'POST',
        { dataMode: 'demo', expectedCaseRevisionId: fixed!.caseRevisionId },
        randomUUID(),
      ),
      params,
    )
    expect(frozen.status, JSON.stringify(frozen.body)).toBe(201)
    const nextRun = frozen.body as { id: string; document: { fingerprint: string } }
    const replacement = await callRoute(
      routes.create,
      f.f.request(
        base,
        'POST',
        {
          ...fields,
          evaluationRunId: nextRun.id,
          evaluationFingerprint: nextRun.document.fingerprint,
          supersedes: {
            requestId: current.item.requestId,
            expectedRevisionId: current.item.revisionId,
            expectedGeneration: current.item.generation,
          },
        },
        randomUUID(),
      ),
      params,
    )
    expect(replacement.status, JSON.stringify(replacement.body)).toBe(201)
    let replacementView = replacement.body as DecisionReviewRequestView
    expect(
      (await callRoute(routes.read, f.f.request(currentPath + '?dataMode=demo'), currentParams))
        .body,
    ).toMatchObject({ item: { state: 'changes_requested' } })
    const replacementParams = { ...params, requestId: replacementView.item.requestId },
      replacementPath = `${base}/${replacementView.item.requestId}/transitions`
    const submitReplacement = (expected: unknown) =>
      callRoute(
        routes.transition,
        f!.f.request(
          replacementPath,
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: replacementView.item.revisionId,
            expectedGeneration: replacementView.item.generation,
            state: 'submitted',
            reason: '수정 평가 제출',
            supersededRequestExpectedHead: expected,
          },
          randomUUID(),
        ),
        replacementParams,
      )
    const head = replacementView.item.supersededRequestExpectedHead!
    const priorToConflict = await counts()
    expect((await submitReplacement({ ...head, generation: head.generation + 1 })).status).toBe(409)
    expect(await counts()).toEqual(priorToConflict)
    const submittedReplacement = await submitReplacement(head)
    expect(submittedReplacement.status, JSON.stringify(submittedReplacement.body)).toBe(200)
    replacementView = submittedReplacement.body as DecisionReviewRequestView
    expect(replacementView.item.state).toBe('submitted')
    expect(
      (await callRoute(routes.read, f.f.request(currentPath + '?dataMode=demo'), currentParams))
        .body,
    ).toMatchObject({ item: { state: 'superseded', canAssign: false, availableTransitions: [] } })
    const terminalBefore = await counts()
    expect((await assignment('admin', USER_ID)).status).toBe(409)
    expect(await counts()).toEqual(terminalBefore)
    const assignKey = randomUUID(),
      assigned = await callRoute(
        routes.assign,
        f.f.request(
          `${base}/${replacementView.item.requestId}/assignments`,
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: replacementView.item.revisionId,
            expectedGeneration: replacementView.item.generation,
            ownerRole: 'editor',
            assigneeUserId: SECOND_USER_ID,
            reason: '검토자 지정',
          },
          assignKey,
        ),
        replacementParams,
      )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    const assignmentBody = {
      dataMode: 'demo',
      expectedRevisionId: replacementView.item.revisionId,
      expectedGeneration: replacementView.item.generation,
      ownerRole: 'editor',
      assigneeUserId: SECOND_USER_ID,
      reason: '검토자 지정',
    }
    const assignmentReplayBefore = await counts()
    expect(
      (
        await callRoute(
          routes.assign,
          f.f.request(
            `${base}/${replacementView.item.requestId}/assignments`,
            'POST',
            assignmentBody,
            assignKey,
          ),
          replacementParams,
        )
      ).body,
    ).toEqual(assigned.body)
    expect(await counts()).toEqual(assignmentReplayBefore)
    await f.f.role('editor')
    await f.f.database.client.query(
      "update memberships set roles=array['editor','budget_approver'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, SECOND_USER_ID],
    )
    const unavailableAuthorDraft = await callRoute(
      routes.create,
      f.f.request(base, 'POST', fields, randomUUID()),
      params,
    )
    expect(unavailableAuthorDraft.status, JSON.stringify(unavailableAuthorDraft.body)).toBe(201)
    const unavailableAuthor = (unavailableAuthorDraft.body as DecisionReviewRequestView).item
    f.f.setActor(authorActor)
    const inactiveReviewerDraft = await callRoute(
      routes.create,
      f.f.request(
        base,
        'POST',
        { ...fields, ownerRole: 'editor', assigneeUserId: SECOND_USER_ID },
        randomUUID(),
      ),
      params,
    )
    expect(inactiveReviewerDraft.status, JSON.stringify(inactiveReviewerDraft.body)).toBe(201)
    const pendingReviewer = (inactiveReviewerDraft.body as DecisionReviewRequestView).item
    await f.f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [scope.organizationId, SECOND_USER_ID],
    )
    const inactiveBefore = await counts()
    expect(
      (
        await callRoute(
          routes.assign,
          f.f.request(
            `${base}/${replacementView.item.requestId}/assignments`,
            'POST',
            assignmentBody,
            assignKey,
          ),
          replacementParams,
        )
      ).status,
    ).toBe(409)
    expect(await counts()).toEqual(inactiveBefore)
    const pendingRead = await callRoute(
      routes.read,
      f.f.request(`${base}/${pendingReviewer.requestId}?dataMode=demo`),
      { ...params, requestId: pendingReviewer.requestId },
    )
    expect(pendingRead.body).toMatchObject({
      item: { canAssign: true, availableTransitions: ['withdrawn'] },
    })
    const unavailableAuthorRead = await callRoute(
      routes.read,
      f.f.request(`${base}/${unavailableAuthor.requestId}?dataMode=demo`),
      { ...params, requestId: unavailableAuthor.requestId },
    )
    expect(unavailableAuthorRead.body).toMatchObject({
      item: { nextActionOwner: { kind: 'author', userId: null, role: null } },
    })
    expect(
      (
        await callRoute(
          routes.transition,
          f.f.request(
            `${base}/${pendingReviewer.requestId}/transitions`,
            'POST',
            {
              dataMode: 'demo',
              expectedRevisionId: pendingReviewer.revisionId,
              expectedGeneration: pendingReviewer.generation,
              state: 'submitted',
              reason: '비활성 검토자 제출 금지',
              supersededRequestExpectedHead: null,
            },
            randomUUID(),
          ),
          { ...params, requestId: pendingReviewer.requestId },
        )
      ).status,
    ).toBe(409)
    expect(await counts()).toEqual(inactiveBefore)
    const readonlyRoutes = createDecisionReviewRoutes({
      ...f.deps,
      capabilities: enterpriseCapabilities(),
    })
    const readonlyDraft = await callRoute(
      readonlyRoutes.read,
      f.f.request(`${base}/${pendingReviewer.requestId}?dataMode=demo`),
      { ...params, requestId: pendingReviewer.requestId },
    )
    expect(readonlyDraft.status, JSON.stringify(readonlyDraft.body)).toBe(200)
    expect(readonlyDraft.body).toMatchObject({
      item: { availableTransitions: [], canAssign: false },
    })
    const readonlyList = await callRoute(
      readonlyRoutes.list,
      f.f.request(base + `?dataMode=demo&evaluationRunId=${run}`),
      params,
    )
    expect(readonlyList.status, JSON.stringify(readonlyList.body)).toBe(200)
    expect(readonlyList.body).toMatchObject({ canCreate: false, reviewedMeans: 'review_only' })
    expect(await counts()).toEqual(inactiveBefore)
    const expiresAt = f.context.now.getTime() + 500
    const clocked = new ManageDecisionReview({
      ...f.deps,
      requestNow: () => new Date(expiresAt + 1),
      decisions: {
        readDecisionEvaluationInSnapshot: async (context, input, tx, purpose) => {
          if (context.now.getTime() > expiresAt) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
          return f!.decisions.readDecisionEvaluationInSnapshot(context, input, tx, purpose)
        },
      },
    })
    await expect(
      clocked.read(f.getContext(), { scope, caseId, requestId: pendingReviewer.requestId }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    await expect(
      clocked.list(f.getContext(), { scope, caseId, evaluationRunId: run }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(await counts()).toEqual(inactiveBefore)
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    expect(
      (await callRoute(routes.create, f.f.request(base, 'POST', fields, createKey), params)).status,
    ).toBe(403)
    expect(
      (await callRoute(routes.read, f.f.request(path + '?dataMode=demo'), itemParams)).status,
    ).toBe(403)
  }, 120000)
})
