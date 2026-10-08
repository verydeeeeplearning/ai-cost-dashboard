import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { recordEvidence } from '../../../support/enterprise-acceptance/record-evidence'
import { afterEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createNumericHttpFixture } from '../../../support/enterprise-acceptance/numeric-http'
import {
  digest,
  ledgerOracle,
  rational,
} from '../../../support/enterprise-acceptance/numeric-oracles'
import type { ResultDocument3 } from '@/application/tca/documents'

let f: Awaited<ReturnType<typeof createNumericHttpFixture>> | undefined
afterEach(async () => f?.close())
describe('V3 독립 숫자 오라클과 실제 TCA 저장·HTTP', () => {
  it('[T04 EE-VERIFY-04] 54.5M 고정 후 교육비 미확인의 알려진 부분합은54M이고 이전 저장 bytes는 같다', async () => {
    f = await createNumericHttpFixture()
    const scenario = f.scenario()
    const preview = await f.http(f.routes.tcaPreview, { scenario })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const document = preview.body as ResultDocument3
    expect(document.result.total).toEqual({
      status: 'calculated',
      value: { amount: String(ledgerOracle.period), currency: 'KRW' },
    })
    const key = randomUUID(),
      body = { scenario, previewFingerprint: document.fingerprint }
    const fixed = await f.http(f.routes.tcaFreeze, body, {}, key)
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(201)
    const record = fixed.body as { id: string; document: ResultDocument3 }
    const raw = async () =>
      (
        await f!.database.client.query(
          'select document::text,input_hash,result_hash,fingerprint from tca_evaluations where id=$1',
          [record.id],
        )
      ).rows
    const before = await raw()
    const nextLedger = await f.unknownTraining()
    const partial = await f.http(f.routes.tcaPreview, {
      scenario: f.scenario(undefined, nextLedger),
    })
    expect(partial.status, JSON.stringify(partial.body)).toBe(200)
    expect((partial.body as ResultDocument3).result.total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: String(ledgerOracle.trainingUnknownPartial), currency: 'KRW' },
    })
    expect((partial.body as ResultDocument3).result.total).not.toHaveProperty('value')
    expect((partial.body as ResultDocument3).result.total).toHaveProperty('missingFields')
    expect(await raw()).toEqual(before)
    const read = await f.http(f.routes.tcaRead, undefined, { runId: record.id })
    expect(read.status).toBe(200)
    expect(read.body).toMatchObject({ access: 'available', document })
    expect((await f.http(f.routes.tcaFreeze, body, {}, key)).body).toEqual(record)
    expect(await raw()).toEqual(before)
    await recordEvidence('tca-training', {
      record,
      partial: partial.body,
      before,
      after: await raw(),
    })
  }, 60_000)

  it('[G09 EE-CALC-09 EE-CALC-20 C05 EE-MODEL-05] 고정 결과·분모 상태·독립 hash를 같은 HTTP 계약에서 대사한다', async () => {
    f = await createNumericHttpFixture()
    const cases = [
      {
        value: '0',
        closed: true,
        expected: { status: 'not_applicable', reasonCode: 'ZERO_VALID_OUTCOMES' },
      },
      {
        value: '20000',
        closed: false,
        expected: { status: 'unknown', reasonCode: 'OUTCOME_COHORT_OPEN' },
      },
      {
        value: '20000',
        closed: true,
        expected: {
          status: 'calculated',
          value: { amount: rational(ledgerOracle.period, 20_000n), currency: 'KRW' },
        },
      },
    ]
    const documents: ResultDocument3[] = []
    for (const row of cases) {
      const scenario = f.scenario(f.outcome(row.value, row.closed))
      const response = await f.http(f.routes.tcaPreview, { scenario })
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      const doc = response.body as ResultDocument3
      documents.push(doc)
      expect(doc.result.unitCost).toMatchObject(row.expected)
      expect(doc.inputHash).toBe(digest(doc.inputManifest))
      expect(doc.resultHash).toBe(digest(doc.result))
      expect(doc.fingerprint).toBe(
        digest({
          engineVersion: doc.engineVersion,
          engineArtifactHash: doc.engineArtifactHash,
          policyVersion: doc.policyVersion,
          inputHash: doc.inputHash,
          resultHash: doc.resultHash,
        }),
      )
      expect((await f.http(f.routes.tcaPreview, { scenario })).body).toEqual(doc)
    }
    await recordEvidence('tca-denominators', { cases, documents })
    const unknown = await f.http(f.routes.tcaPreview, { scenario: f.scenario() })
    expect((unknown.body as ResultDocument3).result.unitCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'OUTCOME_NOT_MEASURED',
    })
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_commercial_contracts')).rows,
    ).toHaveLength(0)
  }, 60_000)

  it('[T08] 모집단·결과 단위·기간이 다르면 결과 단가를 만들지 않는다', async () => {
    f = await createNumericHttpFixture()
    const original = f.outcome('20000')
    if (original.status !== 'calculated') throw new Error('완전 분모 필요')
    for (const quantity of [
      { ...original.quantity, populationId: 'different-cohort' },
      { ...original.quantity, unit: 'token' as const },
      {
        ...original.quantity,
        period: { ...original.quantity.period, start: '2026-10-02T00:00:00Z' },
      },
    ]) {
      const response = await f.http(f.routes.tcaPreview, {
        scenario: f.scenario({ ...original, quantity }),
      })
      expect(response.status, JSON.stringify(response.body)).toBe(422)
      expect(response.body).not.toHaveProperty('result.unitCost.value.amount')
    }
  }, 60_000)
  it('[EE-CALC-05]독립220k토큰 비용을 좁은 API 경계에 저장하고 전체 업무 유효 결과로 자동 승격하지 않는다', async () => {
    f = await createNumericHttpFixture()
    const narrow = await f.narrowLedger(['132000', '88000'])
    const response = await f.http(f.routes.tcaPreview, {
      scenario: f.scenario(undefined, narrow.ledger, narrow.boundary),
    })
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const doc = response.body as ResultDocument3
    expect(doc.result.total).toEqual({
      status: 'calculated',
      value: { amount: '220000', currency: 'KRW' },
    })
    expect(doc.result.unitCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'OUTCOME_NOT_MEASURED',
    })
    expect(doc.result.claimEligibility.realizedSavings).toBe(false)
    const fixed = await f.http(f.routes.tcaFreeze, {
      scenario: f.scenario(undefined, narrow.ledger, narrow.boundary),
      previewFingerprint: doc.fingerprint,
    })
    expect(fixed.status).toBe(201)
    await recordEvidence('api-token-cost', { narrow, preview: response.body, fixed: fixed.body })
    expect(
      (
        await f!.database.client.query<{ document: ResultDocument3 }>(
          'select document from tca_evaluations where id=$1',
          [(fixed.body as { id: string }).id],
        )
      ).rows[0]!.document,
    ).toEqual(doc)
  }, 60_000)
  it('[EE-CALC-07]초안채택14000과최종20000은별도고정정의·모집단·비용경계로산정한다', async () => {
    f = await createNumericHttpFixture()
    const raw = {
      ...f.definition,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      outcomeKind: 'draft_acceptance' as const,
      outcomeUnit: 'accepted_draft',
      populationId: 'accepted-draft-cohort',
      completionRule: '최종 완료와 구분한 초안 채택',
      qualityRule: '초안 채택 검토',
      sloRule: '초안 처리 시간',
    }
    const definition = { ...raw, payloadHash: enterpriseMeasurementRevisionHash(raw) }
    await f.uow.writeSnapshot((tx) => tx.measurements.insertOutcomeDefinition(definition))
    const narrow = await f.narrowLedger(['132000', '88000'])
    const draftScenario = f.scenario(
      {
        status: 'calculated',
        quantity: {
          value: '14000',
          unit: 'item',
          populationId: definition.populationId!,
          period: definition.period,
        },
        definitionRevisionId: definition.id,
        cohortComplete: true,
        measurementKind: 'draft_acceptance',
        confidence: 'assumed',
      },
      narrow.ledger,
      narrow.boundary,
    )
    const draftInput = {
      ...draftScenario,
      tca: { ...draftScenario.tca, outcomeDefinitionRevisionId: definition.id },
    }
    const jointInput = f.scenario(f.outcome('20000'))
    const draft = await f.http(f.routes.tcaPreview, { scenario: draftInput }),
      joint = await f.http(f.routes.tcaPreview, { scenario: jointInput })
    expect(draft.status, JSON.stringify(draft.body)).toBe(200)
    expect(joint.status, JSON.stringify(joint.body)).toBe(200)
    const a = draft.body as ResultDocument3,
      b = joint.body as ResultDocument3
    expect(a.result.unitCost).toMatchObject({
      status: 'calculated',
      value: { amount: rational(220_000n, 14_000n) },
    })
    expect(b.result.unitCost).toMatchObject({
      status: 'calculated',
      value: { amount: rational(ledgerOracle.period, 20_000n) },
    })
    expect(a.inputManifest.boundaryRevisionId).not.toBe(b.inputManifest.boundaryRevisionId)
    expect(a.inputManifest.outcomeDefinition?.id).not.toBe(b.inputManifest.outcomeDefinition?.id)
    await recordEvidence('draft-final-denominators', { draftInput, jointInput, draft: a, joint: b })
  }, 60_000)
})
