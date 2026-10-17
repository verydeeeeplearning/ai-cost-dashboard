import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createDecisionReviewCashFixture } from '../../../support/decision-review-cash'
import { recordSyntheticPaymentClassification } from '../../../support/payment-classification-feed'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import { callRoute } from '../../../support/http'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
import { USER_ID } from '../../../support/platform-db'

describe('고정 지급 분류 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createDecisionReviewCashFixture>>
  beforeAll(async () => {
    f = await createDecisionReviewCashFixture()
  })
  afterAll(async () => {
    await f?.close()
  })
  it('합성 원천이 저장한 두 차원을 명시 선택하고 과거 문서·미분류·원금을 유지합니다', async () => {
    const recorded = await recordSyntheticPaymentClassification(f),
      scope = f.bootstrap.scope,
      caseId = f.reviewCase.decisionCase.id,
      params = { organizationId: scope.organizationId, caseId }
    const counts = async () =>
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_payment_classifications) classifications,(select count(*) from audit_events) audits',
        )
      ).rows[0]
    const before = await counts()
    expect(
      (
        await callRoute(
          recorded.routes.create,
          f.f.request(recorded.path, 'POST', recorded.body, recorded.key),
          params,
        )
      ).body,
    ).toEqual(recorded.document)
    expect(await counts()).toEqual(before)
    expect(
      (
        await callRoute(
          recorded.routes.create,
          f.f.request(
            recorded.path,
            'POST',
            { ...recorded.body, lines: [{ ...recorded.body.lines[0], amount: '99999999' }] },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          recorded.routes.create,
          f.f.request(
            recorded.path,
            'POST',
            {
              ...recorded.body,
              lines: [{ ...recorded.body.lines[0]!, cashEventId: 'foreign-event' }],
            },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).toBe(422)
    const reviewRoute = createDecisionReviewViewRoute(f.deps),
      reviewPath = `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}/review?dataMode=demo&evaluationRunId=${f.reviewEvaluation.id}&fingerprint=${f.reviewEvaluation.document.fingerprint}`
    const read = async (id?: string) =>
      callRoute(
        reviewRoute,
        f.f.request(reviewPath + (id ? `&paymentClassificationId=${id}` : '')),
        params,
      )
    const unselected = await read()
    expect(unselected.status, JSON.stringify(unselected.body)).toBe(200)
    expect(
      (unselected.body as DecisionReviewView).g06.paymentClassifications.candidates,
    ).toMatchObject([
      { id: recorded.document.id, payloadHash: recorded.document.payloadHash, lineCount: 4 },
    ])
    expect(
      (unselected.body as DecisionReviewView).g06.alternatives[1]!.paymentClassification
        .initialExpenditure,
    ).toMatchObject({ status: 'unknown', reasonCode: 'PAYMENT_CLASSIFICATION_UNSELECTED' })
    expect(
      (unselected.body as DecisionReviewView).g06.alternatives[1]!.paymentClassification
        .initialExpenditure,
    ).not.toHaveProperty('knownPartial')
    const selected = await read(recorded.document.id)
    expect(selected.status, JSON.stringify(selected.body)).toBe(200)
    const view = selected.body as DecisionReviewView,
      change = view.g06.alternatives[1]!
    expect(view.g06.paymentClassifications.selected).toEqual(recorded.document)
    expect(change.paymentClassification.initialExpenditure).toMatchObject({
      status: 'calculated',
      value: { amount: '4000000', currency: 'KRW' },
    })
    expect(change.paymentClassification.capitalExpenditure).toMatchObject({
      status: 'calculated',
      value: { amount: '2000000', currency: 'KRW' },
    })
    expect(change.timeline?.cash.switchOutflow).toMatchObject({ amount: '6100000' })
    expect(change.timeline?.periodCost).toMatchObject({
      status: 'calculated',
      value: { amount: '3050000' },
    })
    expect(
      change.paymentClassification.events.some(
        (event) => event.phase === 'initial' && event.nature === 'capital',
      ),
    ).toBe(true)
    const partialBody = {
      ...recorded.body,
      parentClassificationId: recorded.document.id,
      lines: recorded.body.lines.map((line) =>
        line.nature === 'capital' ? { ...line, phase: 'unknown' as const } : line,
      ),
    }
    const partialResponse = await callRoute(
      recorded.routes.create,
      f.f.request(recorded.path, 'POST', partialBody, randomUUID()),
      params,
    )
    expect(partialResponse.status, JSON.stringify(partialResponse.body)).toBe(201)
    const partial = partialResponse.body as PaymentClassificationDocument,
      partialView = (await read(partial.id)).body as DecisionReviewView
    expect(partialView.g06.alternatives[1]!.paymentClassification.initialExpenditure).toMatchObject(
      { status: 'unknown', knownPartial: { amount: '2000000' } },
    )
    expect(partialView.g06.alternatives[1]!.paymentClassification.capitalExpenditure).toMatchObject(
      { status: 'calculated', value: { amount: '2000000' } },
    )
    expect((await read(recorded.document.id)).body as DecisionReviewView).toMatchObject({
      g06: { paymentClassifications: { selected: recorded.document } },
    })
    expect((await read()).body as DecisionReviewView).toMatchObject({
      g06: { paymentClassifications: { selected: null } },
    })
    const list = await callRoute(
      recorded.routes.list,
      f.f.request(
        `${recorded.path}?dataMode=demo&evaluationRunId=${f.reviewEvaluation.id}&fingerprint=${f.reviewEvaluation.document.fingerprint}`,
      ),
      params,
    )
    expect(list.status).toBe(200)
    const exact = await callRoute(
      recorded.routes.read,
      f.f.request(`${recorded.path}/${recorded.document.id}?dataMode=demo`),
      { ...params, classificationId: recorded.document.id },
    )
    expect(exact.body).toEqual(recorded.document)
    await expect(
      f.f.database.client.query(
        'update enterprise_payment_classifications set payload=payload where id=$1',
        [recorded.document.id],
      ),
    ).rejects.toThrow()
    await expect(
      f.f.database.client.query('delete from enterprise_payment_classifications where id=$1', [
        recorded.document.id,
      ]),
    ).rejects.toThrow()
    const after = await counts()
    await f.f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    expect((await read(recorded.document.id)).status).toBe(404)
    expect(
      (
        await callRoute(
          recorded.routes.create,
          f.f.request(recorded.path, 'POST', recorded.body, recorded.key),
          params,
        )
      ).status,
    ).toBe(404)
    expect(await counts()).toEqual(after)
  })
})
