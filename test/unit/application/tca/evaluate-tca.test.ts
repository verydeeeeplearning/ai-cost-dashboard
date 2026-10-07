import { TCA_ENGINE_ARTIFACT_HASH } from '@/application/tca/engine-artifact'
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
import {
  evidenceSource,
  evidenceCapture,
  evidenceRevision,
  evidenceRights,
  evidenceId,
  fixedEvidenceRevision,
} from '../../../support/enterprise-evidence'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import type { TcaFixedEvidence } from '@/application/tca/fixed-evidence'
import { readTcaEvidenceBindings } from '@/application/tca/fixed-evidence'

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
function linkedSample() {
  const data = sample()
  if (data.boundary.target.type !== 'service') throw new Error('service fixture')
  const context = {
    scope: 'organization' as const,
    organizationId: data.boundary.organizationId,
    dataMode: data.boundary.dataMode,
  }
  const source = fixedEvidenceRevision({ ...evidenceSource, context })
  const capture = fixedEvidenceRevision({ ...evidenceCapture, context })
  const evidence = fixedEvidenceRevision({ ...evidenceRevision, context })
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    ...evidence,
    id: evidenceId(2901),
    entityId: evidenceId(2902),
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: {
      type: 'business_service',
      entityId: data.boundary.target.serviceId,
      revisionId: data.boundary.target.serviceRevisionId,
    },
    status: 'approximate',
    reviewedAs: 'general_reference',
    differences: ['합성 추정'],
    reason: '합성 계보 검증',
    reviewerId: evidence.createdBy,
    reviewedAt: evidence.createdAt,
  })
  const ref = {
    ...context,
    dataType: source.sourceKind,
    revisionId: evidence.id,
    applicabilityRevisionId: applicability.id,
  }
  const line = { ...data.ledger.lines[0]!, evidence: [ref], provenance: evidence.provenance }
  line.payloadHash = computeTcaRevisionHash(line)
  const ledger = { ...data.ledger, lines: [line, ...data.ledger.lines.slice(1)] }
  ledger.payloadHash = computeTcaRevisionHash(ledger)
  const input = { ...data.input, tca: { ...data.input.tca, ledgerHash: ledger.payloadHash } }
  const fixed: TcaFixedEvidence = {
    lineRevisionId: line.id,
    ref,
    binding: { source, capture, evidence, rights: evidenceRights, applicability },
  }
  return { ...data, input, ledger, evidenceBindings: [fixed] }
}

describe('TC 입력7·결과3의 고정 평가', () => {
  it('현재 소스 artifact를 manifest와 지문에 고정하고 자체 해시가 맞는 다른 artifact를 거부한다', async () => {
    const hasher = new Sha256Hasher()
    const document = await evaluateTca(sample(), hasher)
    expect(document.engineArtifactHash).toBe(TCA_ENGINE_ARTIFACT_HASH)
    expect(document.inputManifest.engineArtifactHash).toBe(TCA_ENGINE_ARTIFACT_HASH)
    const inputManifest = { ...document.inputManifest, engineArtifactHash: 'a'.repeat(64) }
    const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: document.engineVersion,
        engineArtifactHash: inputManifest.engineArtifactHash,
        policyVersion: document.policyVersion,
        inputHash,
        resultHash: document.resultHash,
      }),
    )
    expect(() =>
      parseTcaResultDocument({
        ...document,
        engineArtifactHash: inputManifest.engineArtifactHash,
        inputManifest,
        inputHash,
        fingerprint,
      }),
    ).toThrow()
    const { engineArtifactHash: _manifestHash, ...unpinnedManifest } = document.inputManifest
    void _manifestHash
    expect(() => parseTcaResultDocument({ ...document, inputManifest: unpinnedManifest })).toThrow()
  })
  it('연결 비용행의 출처·캡처·원문·권리·적용 판단을 입력 해시에 직접 고정한다', async () => {
    const data = linkedSample()
    const fixed = data.evidenceBindings[0]!
    const document = await evaluateTca(data, new Sha256Hasher())
    expect(document.inputManifest.evidenceBindings).toEqual([
      {
        lineRevisionId: fixed.lineRevisionId,
        ref: fixed.ref,
        source: {
          id: fixed.binding.source.id,
          hash: fixed.binding.source.payloadHash,
          schemaVersion: fixed.binding.source.sourceSchemaVersion,
        },
        capture: {
          id: fixed.binding.capture.id,
          hash: fixed.binding.capture.payloadHash,
          mode: 'stored',
          rawBytesHash: fixed.binding.capture.capture.rawBytesHash,
          capturedAt: fixed.binding.capture.capture.capturedAt,
        },
        evidence: {
          id: fixed.binding.evidence.id,
          hash: fixed.binding.evidence.payloadHash,
          referenceRevisionId: null,
        },
        captureRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        processingRights: { id: evidenceRights.id, hash: evidenceRights.payloadHash },
        applicability: {
          id: fixed.binding.applicability.id,
          hash: fixed.binding.applicability.payloadHash,
        },
      },
    ])
    expect(parseTcaResultDocument(document)).toEqual(document)
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      id: evidenceId(2903),
      revisionNo: 2,
      parentRevisionId: evidenceRights.id,
      attribution: '변경된 합성 이용 조건',
    })
    const changed = await evaluateTca(
      { ...data, evidenceBindings: [{ ...fixed, processingRights: rights }] },
      new Sha256Hasher(),
    )
    expect(changed.inputHash).not.toBe(document.inputHash)
    expect(changed.resultHash).toBe(document.resultHash)
    expect(changed.inputManifest.evidenceBindings[0]!.captureRights).toEqual(
      document.inputManifest.evidenceBindings[0]!.captureRights,
    )
  })
  it('근거 생략·중복·사슬 변조는 합성 비용행에서도 거부한다', async () => {
    const data = linkedSample()
    const fixed = data.evidenceBindings[0]!
    for (const evidenceBindings of [
      [],
      [fixed, fixed],
      [
        {
          ...fixed,
          binding: { ...fixed.binding, source: { ...fixed.binding.source, publisher: '변조' } },
        },
      ],
      [
        {
          ...fixed,
          binding: {
            ...fixed.binding,
            capture: { ...fixed.binding.capture, sourceRevisionId: evidenceId(2999) },
          },
        },
      ],
    ]) {
      await expect(
        evaluateTca({ ...data, evidenceBindings }, new Sha256Hasher()),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    }
  })
  it('원장 근거 적용 대상은 비용행 ID가 아닌 고정 업무 서비스 개정이다', async () => {
    const data = linkedSample()
    const fixed = data.evidenceBindings[0]!
    const calls: unknown[][] = []
    const found = await readTcaEvidenceBindings(
      {
        readFixedEvidenceBinding: async (...args) => {
          calls.push(args)
          return fixed.binding
        },
      },
      data.boundary,
      data.ledger.lines,
    )
    expect(found).toHaveLength(1)
    expect(calls[0]?.[3]).toBe(
      data.boundary.target.type === 'service' ? data.boundary.target.serviceRevisionId : null,
    )
    expect(calls[0]?.[3]).not.toBe(fixed.lineRevisionId)
    const other = fixedEvidenceRevision({
      ...fixed.binding.applicability,
      target: {
        type: 'business_service' as const,
        entityId: evidenceId(2999),
        revisionId: evidenceId(2998),
      },
    })
    await expect(
      readTcaEvidenceBindings(
        { readFixedEvidenceBinding: async () => ({ ...fixed.binding, applicability: other }) },
        data.boundary,
        data.ledger.lines,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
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
