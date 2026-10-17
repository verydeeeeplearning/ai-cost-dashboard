import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { decisionValueEffectKey } from '@/application/enterprise/use-cases/manage-decision-value-attribution'
import type {
  ObservationFields,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import type { StoredDecisionValueAttribution } from '@/application/enterprise/dtos/decision-value-attribution'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import type { createDecisionFollowupSqlFixture } from './decision-followup-sql'
import { callRoute } from './http'

/** 재무 확정 없이 검토한 합성 원가 차이 후보를 정상 명령으로 귀속합니다. */
export async function recordDecisionFollowupValueFixture(
  fixture: Awaited<ReturnType<typeof createDecisionFollowupSqlFixture>>,
) {
  const { f, comparison } = fixture,
    c = f.getContext(),
    scope = f.scope,
    basis = comparison.result.basis
  if (comparison.result.cost.status !== 'calculated')
    throw new Error('고정 원가 차이가 필요합니다.')
  const amount = parseEnterpriseDecimal(comparison.result.cost.delta)
    .times(Decimal.parse('-1'))
    .toString()
  const observations = new Observations({
    ...fixture.deps,
    capabilities: enterpriseCapabilities({ ...fixture.deps.capabilities, values: true }),
  })
  const fields: Extract<ObservationFields, { recordKind: 'value_claim' }> = {
    recordKind: 'value_claim',
    serviceId: basis.serviceId,
    period: basis.period,
    currency: basis.currency,
    recognitionBasis: basis.recognitionBasis,
    scopeKey: basis.scopeKey,
    kind: 'cash_saving',
    amount,
    effectKey: 'unresolved-fixed-source',
    duplicateResolution: 'unresolved',
    state: 'draft',
    evidenceRevisionIds: [fixture.costs.actual.ledger.id],
    adjustments: [],
    syntheticDependency: true,
  }
  const prepare = async () => {
    let view = await observations.revise(c, {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields,
    })
    const source = await fixture.unitOfWork.readSnapshot((tx) =>
      tx.valueAttributions!.sources.hydrate(
        c,
        {
          ...scope,
          caseId: f.caseId,
          comparisonId: comparison.id,
          comparisonPayloadHash: comparison.payloadHash,
          valueClaimRevisionId: view.revision.id,
          valueClaimPayloadHash: view.revision.payloadHash,
          resolution: 'representative',
          logicalCommandId: randomUUID(),
        },
        'read',
      ),
    )
    const effectKey = await decisionValueEffectKey(scope, source.effectOrigin, f.deps.hasher)
    view = await observations.revise(c, {
      scope,
      entityId: view.revision.entityId,
      expectedRevisionId: view.revision.id,
      expectedGeneration: view.generation,
      fields: { ...fields, effectKey, state: 'evidence_attached' },
    })
    view = await observations.revise(c, {
      scope,
      entityId: view.revision.entityId,
      expectedRevisionId: view.revision.id,
      expectedGeneration: view.generation,
      fields: { ...fields, effectKey, state: 'reviewed', duplicateResolution: 'representative' },
    })
    return view
  }
  const value = await prepare()
  const bodyFor = (claim: ObservationViewDto) => ({
    dataMode: 'demo',
    comparisonId: comparison.id,
    comparisonPayloadHash: comparison.payloadHash,
    valueClaimRevisionId: claim.revision.id,
    valueClaimPayloadHash: claim.revision.payloadHash,
    resolution: 'representative',
  })
  const key = randomUUID(),
    path = fixture.base + '/value-attributions',
    body = bodyFor(value)
  const response = await callRoute(
    fixture.routes.createAttribution,
    f.f.request(path, 'POST', body, key),
    fixture.params,
  )
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return {
    value,
    attribution: response.body as StoredDecisionValueAttribution,
    body,
    key,
    path,
    prepare,
    bodyFor,
    observations,
    fields,
  }
}
