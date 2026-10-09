import { describe, expect, it } from 'vitest'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { projectSupportCharge } from '@/application/tca/project-support-charge'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import type { SupportChargePolicyRevision } from '@/domain/tca/support-charge-revision'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { evaluateArchivedTca } from '@/infrastructure/tca/archives/tca-953320.mjs'
import { replayArchivedLegacyPlan } from '@/infrastructure/tca/archives/legacy-projection-aaa49a.mjs'
import {
  ARCHIVED_953_TCA_ARTIFACT_HASH,
  KNOWN_TCA_ARTIFACT_HASHES,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import {
  ARCHIVED_LEGACY_PROJECTION_AAA_HASH,
  KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES,
} from '@/infrastructure/tca/legacy-projection-artifact-registry'
import { fixture, id } from '../../domain/tca/ledger-fixture'
import { syntheticScenario } from '../../../support/application'
import { legacyReplayFixture } from '../../../support/legacy-plan-replay'

const tcHash = '953320efdaa5d103627c2935ffcf7110e483638a797f27ee76b7cbb4bede1441'
const projectionHash = 'aaa49ae40373e5fb3599083a2cf3a3ce1d86ff1457198ecc298cc76c3a63f788'
const hasher = new NodeSha256Hasher()

async function sample() {
  const f = fixture()
  const rawBoundary = {
    ...f.boundary,
    categoryScope: f.boundary.categoryScope.map((row) =>
      row.categoryId === 'maintenance_support'
        ? { ...row, status: 'included' as const, reason: null }
        : row,
    ),
  }
  const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
  const source = {
    ...f.ledger,
    lines: f.ledger.lines.map((line) => ({ ...line, payloadHash: computeTcaRevisionHash(line) })),
  }
  const sourceLedger = { ...source, payloadHash: computeTcaRevisionHash(source) }
  const rawPolicy: SupportChargePolicyRevision = {
    organizationId: boundary.organizationId,
    dataMode: 'demo',
    id: id(800),
    entityId: id(801),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: id(2),
    createdAt: '2026-10-08T00:00:00Z',
    boundaryRevisionId: boundary.id,
    name: '합성 지원료',
    policy: {
      version: 1,
      currency: 'KRW',
      rateBasis: 'declared_assumption',
      kind: 'rate',
      rate: '0.1',
      minimumAmount: null,
      maximumAmount: null,
    },
    evidence: [],
    assumptions: ['보관 엔진 검증용 합성 정책'],
  }
  const policy = { ...rawPolicy, payloadHash: await enterpriseRevisionHash(rawPolicy, hasher) }
  const projected = await projectSupportCharge(
    {
      boundary,
      ledger: sourceLedger,
      policy,
      baseLineRevisionIds: [sourceLedger.lines[8]!.id],
      dependencies: [],
      metadata: {
        calculationId: id(900),
        lineId: id(901),
        entityId: id(902),
        economicEventId: id(903),
        createdBy: id(2),
        createdAt: '2026-10-08T00:00:00Z',
        cashDate: boundary.period.start,
      },
    },
    hasher,
  )
  const rawLedger = { ...sourceLedger, id: id(904), lines: [...sourceLedger.lines, projected.line] }
  const ledger = { ...rawLedger, payloadHash: computeTcaRevisionHash(rawLedger) }
  const input = {
    ...syntheticScenario(),
    schemaVersion: 7 as const,
    tca: {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      policyVersion: 'tca-recognition/1' as const,
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown' as const, reasonCode: 'ARCHIVE_SYNTHETIC_PLANNING' },
    },
  }
  return {
    input,
    boundary,
    ledger,
    supportBindings: [
      {
        calculation: projected.calculation,
        policy,
        boundary,
        sourceLedger,
        outputLine: projected.line,
        evidenceBindings: [],
        projectionBindings: [],
      },
    ],
  }
}

describe('지원료 소비 전 TC953·계획aaa의 불변 보관 엔진', () => {
  it('두 정확 아티팩트를 유한 registry에 등록한다', () => {
    expect(ARCHIVED_953_TCA_ARTIFACT_HASH).toBe(tcHash)
    expect(KNOWN_TCA_ARTIFACT_HASHES).toContain(tcHash)
    expect(ARCHIVED_LEGACY_PROJECTION_AAA_HASH).toBe(projectionHash)
    expect(KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES).toContain(projectionHash)
  })

  it('지원료 원천·모수·정책·새 금액의 전체 TC 문서와 해시를 독립 bundle에서 재현한다', async () => {
    const fixed = await sample()
    const before = canonicalJson(fixed)
    const current = await evaluateTca(fixed, hasher)
    const archived = await evaluateArchivedTca(fixed, hasher)
    expect(archived.engineArtifactHash).toBe(tcHash)
    expect(current.engineArtifactHash).not.toBe(tcHash)
    expect(archived.scenario).toEqual(current.scenario)
    expect(archived.result).toEqual(current.result)
    expect(archived.resultHash).toBe(current.resultHash)
    const { engineArtifactHash: archivedArtifact, ...archivedInputs } = archived.inputManifest
    const { engineArtifactHash: currentArtifact, ...currentInputs } = current.inputManifest
    expect(archivedArtifact).toBe(archived.engineArtifactHash)
    expect(currentArtifact).toBe(current.engineArtifactHash)
    expect(archivedInputs).toEqual(currentInputs)
    for (const document of [archived, current]) {
      expect(document.inputHash).toBe(await hasher.sha256Hex(canonicalJson(document.inputManifest)))
      expect(document.resultHash).toBe(await hasher.sha256Hex(canonicalJson(document.result)))
      expect(document.fingerprint).toBe(
        await hasher.sha256Hex(
          canonicalJson({
            engineVersion: document.engineVersion,
            engineArtifactHash: document.engineArtifactHash,
            policyVersion: document.policyVersion,
            inputHash: document.inputHash,
            resultHash: document.resultHash,
          }),
        ),
      )
      expect(canonicalJson(await reproduceTcaForArtifact(document, fixed, hasher))).toBe(
        canonicalJson(document),
      )
    }
    expect(archived.inputManifest.supportBindings?.[0]?.baseLineRevisions).toEqual([
      {
        id: fixed.supportBindings[0]!.sourceLedger.lines[8]!.id,
        hash: fixed.supportBindings[0]!.sourceLedger.lines[8]!.payloadHash,
      },
    ])
    expect(canonicalJson(fixed)).toBe(before)
  })

  it('계산 결과와 해당 hash를 함께 바꾼 자기 일치 위조도 실제 지원료 재계산으로 거부한다', async () => {
    const fixed = await sample()
    const binding = fixed.supportBindings[0]!
    const raw = {
      ...binding.calculation,
      result: {
        ...binding.calculation.result,
        cost: calculatedCost(Money.of(Decimal.parse('999999'), 'KRW')),
      },
    }
    const calculation = { ...raw, payloadHash: await enterpriseRevisionHash(raw, hasher) }
    await expect(
      evaluateArchivedTca({ ...fixed, supportBindings: [{ ...binding, calculation }] }, hasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      evaluateArchivedTca({ ...fixed, supportBindings: [] }, hasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it.each(['selected', 'baseline'] as const)(
    '구형 %s 계획의 금액 객체·native 기간·전체 proof를 별도 bundle로 복원한다',
    async (selection) => {
      const { scope, source, dependencies } = await legacyReplayFixture()
      const deps = { ...dependencies, projectionArtifactHash: projectionHash }
      const before = canonicalJson(source)
      const current = await replayFixedLegacyPlan(scope, source, selection, deps)
      const archived = await replayArchivedLegacyPlan(scope, source, selection, deps)
      expect(canonicalJson(archived)).toBe(canonicalJson(current))
      expect(canonicalJson(source)).toBe(before)
    },
  )
})
