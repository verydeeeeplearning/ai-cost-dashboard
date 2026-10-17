import { expect, it } from 'vitest'
import { supplyChainRegisteredGoodputSchema } from '@/infrastructure/persistence/token-supply-chain-schema'
import { caseRevision, uid } from '../../domain/enterprise/decision-fixtures'

const basis = {
  organizationId: caseRevision.organizationId,
  dataMode: caseRevision.dataMode,
  serviceKey: 'support',
  period: caseRevision.period,
  populationId: 'roots',
  cohortId: 'daily',
  configurationKey: 'recipe-a',
  definitionKey: 'joint',
  unit: 'item',
  definitionRevisionId: uid(20),
  definitionHash: 'a'.repeat(64),
  requirementRevisionId: uid(21),
  requirementHash: 'b'.repeat(64),
  resultBinding: {
    result: { kind: 'dataset', revisionId: uid(300), payloadHash: 'c'.repeat(64) },
    metadataHash: 'd'.repeat(64),
    targetHash: 'e'.repeat(64),
    applicability: 'direct',
  },
  modelKey: 'model-a',
  engineKey: 'engine-a',
  precisionKey: 'fp8',
  inputTokens: 1000,
  outputTokens: 100,
  concurrency: 1,
}
const value = {
  basis,
  evidenceRef: {
    scope: 'organization',
    organizationId: basis.organizationId,
    dataMode: basis.dataMode,
    dataType: 'synthetic_fixture',
    revisionId: uid(301),
    applicabilityRevisionId: uid(302),
  },
  quantity: '0.333333333333',
  representation: 'per_replica_period',
  jointBasis: 'direct_joint',
  includedLossDimensions: ['quality_rejection', 'SLO_rejection'],
  additionalLosses: [],
}

it('정확한 1/3 분수를 저장하고 기존 quantity만 있는 값에 새 key를 주입하지 않습니다', () => {
  const fixed = { ...value, exactQuantity: { numerator: '1', denominator: '3' } }
  expect(supplyChainRegisteredGoodputSchema.parse(fixed)).toEqual(fixed)
  expect(supplyChainRegisteredGoodputSchema.parse(value)).toEqual(value)
  expect(
    supplyChainRegisteredGoodputSchema.parse({
      ...fixed,
      quantity: '0',
      exactQuantity: { numerator: '0', denominator: '3' },
    }).quantity,
  ).toBe('0')
})
it('분모 0·음수/소수/별도 key·표시값과 다른 분수·null quantity는 거부합니다', () => {
  for (const exactQuantity of [
    { numerator: '1', denominator: '0' },
    { numerator: '-1', denominator: '3' },
    { numerator: '1.1', denominator: '3' },
    { numerator: '1', denominator: '03' },
    { numerator: '2', denominator: '3' },
    { numerator: '1', denominator: '3', source: 'client' },
  ])
    expect(supplyChainRegisteredGoodputSchema.safeParse({ ...value, exactQuantity }).success).toBe(
      false,
    )
  expect(
    supplyChainRegisteredGoodputSchema.safeParse({
      ...value,
      quantity: null,
      exactQuantity: { numerator: '1', denominator: '3' },
    }).success,
  ).toBe(false)
})
