import { describe, expect, it } from 'vitest'
import { evaluateTca, normalizeTcaScenario } from '@/application/tca/evaluate-tca'
import { engineVersionOf } from '@/application/engine-version'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { fixture } from '../../domain/tca/ledger-fixture'
import { syntheticScenario } from '../../../support/application'
import { measurementDefinition } from '../../../support/enterprise-measurements'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'

function sample() {
  const source = fixture()
  const boundary = { ...source.boundary, payloadHash: computeTcaRevisionHash(source.boundary) }
  const lines = source.ledger.lines.map((line) => ({
    ...line,
    payloadHash: computeTcaRevisionHash(line),
  }))
  const ledger = { ...source.ledger, lines }
  const fixedLedger = { ...ledger, payloadHash: computeTcaRevisionHash(ledger) }
  const input = parseTcaScenarioInput({
    ...syntheticScenario(),
    schemaVersion: 7,
    tca: {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: fixedLedger.id,
      ledgerHash: fixedLedger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
    },
  })
  return { input, boundary, ledger: fixedLedger }
}

describe('TC 입력7·결과3의 고정 평가', () => {
  it('단위 비용은 고정된 완성 정의·모집단·기간과 합성 가정 분모에서 산정한다', async () => {
    const data = sample()
    if (data.boundary.target.type !== 'service') throw new Error('서비스 fixture 필요')
    const value = {
      ...measurementDefinition,
      organizationId: data.boundary.organizationId,
      dataMode: data.boundary.dataMode,
      serviceId: data.boundary.target.serviceId,
      period: data.boundary.period,
    }
    const definition = { ...value, payloadHash: enterpriseMeasurementRevisionHash(value) }
    const outcome = {
      status: 'calculated' as const,
      quantity: {
        value: '10000',
        unit: 'item' as const,
        period: definition.period,
        populationId: definition.populationId,
      },
      definitionRevisionId: definition.id,
      cohortComplete: true,
      measurementKind: definition.outcomeKind,
      confidence: 'assumed' as const,
    }
    const input = {
      ...data.input,
      tca: { ...data.input.tca, outcomeDefinitionRevisionId: definition.id, outcome },
    }
    const result = await evaluateTca({ ...data, input, definition }, new Sha256Hasher())
    expect(result.result.unitCost).toEqual({
      status: 'calculated',
      value: { amount: '5450', currency: 'KRW' },
    })
    expect(result.inputManifest.outcomeDefinition).toEqual({
      id: definition.id,
      hash: definition.payloadHash,
    })
    expect(parseTcaResultDocument(result)).toEqual(result)
    const zero = await evaluateTca(
      {
        ...data,
        definition,
        input: {
          ...input,
          tca: {
            ...input.tca,
            outcome: { ...outcome, quantity: { ...outcome.quantity, value: '0' } },
          },
        },
      },
      new Sha256Hasher(),
    )
    expect(zero.result.unitCost).toEqual({
      status: 'not_applicable',
      reasonCode: 'ZERO_VALID_OUTCOMES',
    })
    await expect(evaluateTca({ ...data, input }, new Sha256Hasher())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    for (const changed of [
      { ...outcome, confidence: 'observed' as const },
      { ...outcome, quantity: { ...outcome.quantity, populationId: 'other-cohort' } },
    ]) {
      await expect(
        evaluateTca(
          { ...data, definition, input: { ...input, tca: { ...input.tca, outcome: changed } } },
          new Sha256Hasher(),
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    }
  })

  it('TC 입력은 구형 엔진으로 내려가지 않고 원장 행만 한 번 합산한다', async () => {
    const data = sample()
    const result = await evaluateTca(data, new Sha256Hasher())
    expect(engineVersionOf(data.input)).toBe('tca-1.0.0')
    expect(result.version).toBe(3)
    expect(result.result.total.status).toBe('calculated')
    expect(result.result.rows).toHaveLength(data.ledger.lines.length)
    expect(parseTcaResultDocument(result)).toEqual(result)
  })

  it('고정 경계·원장 hash 또는 조직이 다르면 계산하지 않는다', async () => {
    const data = sample()
    for (const tca of [
      { ...data.input.tca, ledgerHash: '1'.repeat(64) },
      { ...data.input.tca, organizationId: '99999999-9999-4999-8999-999999999999' },
    ]) {
      await expect(
        evaluateTca({ ...data, input: { ...data.input, tca } }, new Sha256Hasher()),
      ).rejects.toThrow()
    }
  })

  it('자료 미입수에서 부분합을 전체 비용·단가·실현 성과로 표시하지 않는다', async () => {
    const data = sample()
    const boundary = {
      ...data.boundary,
      expectedInputs: [
        ...data.boundary.expectedInputs,
        { key: 'missing-personnel', categoryId: 'personnel' as const, required: true },
      ],
    }
    boundary.payloadHash = computeTcaRevisionHash(boundary)
    const input = { ...data.input, tca: { ...data.input.tca, boundaryHash: boundary.payloadHash } }
    const result = await evaluateTca({ ...data, input, boundary }, new Sha256Hasher())
    expect(result.result.total).toMatchObject({ status: 'unknown' })
    expect(result.result.unitCost).toMatchObject({ status: 'unknown' })
    expect(result.result.claimEligibility).toEqual({ boundaryTotal: false, realizedSavings: false })
  })

  it('새 입력의 필수 참조와 추가 필드를 엄격히 검사한다', () => {
    const { input } = sample()
    expect(() => parseTcaScenarioInput({ ...input, tca: undefined })).toThrow()
    expect(() =>
      parseTcaScenarioInput({ ...input, tca: { ...input.tca, privateAmount: '5000000' } }),
    ).toThrow()
    expect(() => scenarioInputSchema.parse(input)).toThrow()
  })

  it('현재 권한·상태 projection을 추가한 결과 또는 변조 결과를 reader가 거부한다', async () => {
    const document = await evaluateTca(sample(), new Sha256Hasher())
    expect(() => parseTcaResultDocument({ ...document, currentAccess: 'granted' })).toThrow()
    expect(() => parseTcaResultDocument({ ...document, resultHash: '1'.repeat(64) })).toThrow()
    expect(() => parseTcaResultDocument({ ...document, engineVersion: '1.3.0' })).toThrow()
  })

  it('구형 입력의 정규 의미를 새 참조 없이 보존하며 같은 입력을 재현한다', async () => {
    const data = sample()
    const before = canonicalJson(scenarioInputSchema.parse(syntheticScenario()))
    const normalized = normalizeTcaScenario(data.input)
    expect(normalized.schemaVersion).toBe(7)
    const first = await evaluateTca(data, new Sha256Hasher())
    const second = await evaluateTca(data, new Sha256Hasher())
    expect(second).toEqual(first)
    expect(canonicalJson(scenarioInputSchema.parse(syntheticScenario()))).toBe(before)
  })
})
