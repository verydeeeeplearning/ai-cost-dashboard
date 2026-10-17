import { describe, expect, it } from 'vitest'
import {
  assertRegisteredSupplyChainObservation,
  type RegisteredSupplyChainObservation,
} from '@/domain/enterprise/registered-supply-chain-observation'
import { caseRevision, uid } from './decision-fixtures'
import { InvalidInputError } from '@/domain/errors/domain-error'

const capture = (): RegisteredSupplyChainObservation => ({
  format: 'registered-supply-chain-observation',
  version: 1,
  context: {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    serviceId: uid(1),
    serviceKey: 'support',
    period: caseRevision.period,
    populationId: 'roots',
    cohortId: 'october',
    configurationKey: 'api/v1',
    configurationHash: 'a'.repeat(64),
    definitionKey: 'joint',
    definitionRevisionId: uid(20),
    definitionHash: 'b'.repeat(64),
    requirementRevisionId: uid(21),
    requirementHash: 'c'.repeat(64),
    unit: 'item',
  },
  decisionRecordId: uid(700),
  executionObservationRevisionId: uid(701),
  executionObservationHash: 'd'.repeat(64),
  applicationCoverageRevisionId: null,
  billing: { closed: null, allPaidAttemptsConfirmed: null, observedAt: null },
  factRefs: [
    {
      sourceId: 'registered-feed',
      sourceRecordKey: 'invoice',
      sourceRevision: '1',
      payloadHash: 'e'.repeat(64),
    },
  ],
  registeredResult: null,
  costPolicy: { adjustmentPolicy: 'unknown', eventRelations: [] },
})
describe('등록 공급망 관측 capture 계약', () => {
  it('원천의 null 청구 종료·유료 시도와 고정 fact ref를 그대로 허용합니다', () => {
    expect(() => assertRegisteredSupplyChainObservation(capture())).not.toThrow()
  })
  it('별도 workflow·client 금액·unknown을0으로 덮는 필드를 허용하지 않습니다', () => {
    expect(() =>
      assertRegisteredSupplyChainObservation({ ...capture(), claimedSavings: '100' }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertRegisteredSupplyChainObservation({
        ...capture(),
        billing: { ...capture().billing, closed: 'true' },
      }),
    ).toThrow(InvalidInputError)
  })
  it('누락 boolean·alias 개정·누락 hash를 고정 등록으로 취급하지 않습니다', () => {
    expect(() =>
      assertRegisteredSupplyChainObservation({ ...capture(), billing: { observedAt: null } }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertRegisteredSupplyChainObservation({
        ...capture(),
        factRefs: [{ ...capture().factRefs[0], sourceRevision: 'latest' }],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertRegisteredSupplyChainObservation({ ...capture(), executionObservationHash: null }),
    ).toThrow(InvalidInputError)
  })
  it('등록 hash가 없는 context 구성과 수량 단위 변경을 거부합니다', () => {
    expect(() =>
      assertRegisteredSupplyChainObservation({
        ...capture(),
        context: { ...capture().context, configurationHash: '', unit: 'token' },
      }),
    ).toThrow(InvalidInputError)
  })
})
