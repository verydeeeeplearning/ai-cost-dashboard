import golden from '../../../support/fixtures/tca-979-record.json'
import { describe, expect, it } from 'vitest'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TCA_ENGINE_VERSION, TCA_POLICY_VERSION } from '@/application/tca/documents'
import {
  ARCHIVED_979_TCA_ARTIFACT_HASH,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { fixture } from '../../domain/tca/ledger-fixture'
import { syntheticScenario } from '../../../support/application'

function input(): Parameters<typeof evaluateTca>[0] {
  const data = fixture()
  const boundary = { ...data.boundary, payloadHash: computeTcaRevisionHash(data.boundary) }
  const value = {
    ...data.ledger,
    lines: data.ledger.lines.map((line) => ({
      ...line,
      payloadHash: computeTcaRevisionHash(line),
    })),
  }
  const ledger = { ...value, payloadHash: computeTcaRevisionHash(value) }
  return {
    boundary,
    ledger,
    input: {
      ...syntheticScenario(),
      schemaVersion: 7 as const,
      tca: {
        organizationId: boundary.organizationId,
        dataMode: boundary.dataMode,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: TCA_POLICY_VERSION,
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown' as const, reasonCode: 'SYNTHETIC_PLANNING' },
      },
    },
  }
}
const identity = {
  version: 3 as const,
  engineVersion: TCA_ENGINE_VERSION,
  policyVersion: TCA_POLICY_VERSION,
  engineArtifactHash: '97937767c6163a749f9a8df19c634ee4bf4d578e9e3526f9952373a02c8874ed',
}

describe('979 TC 엔진의 유한 아티팩트 선택', () => {
  it('변경 전 저장한 전체 골든 JSON과 입력·결과·지문을 재현한다', async () => {
    const reproduced = await reproduceTcaForArtifact(
      golden.identity,
      golden.fixed as unknown as Parameters<typeof evaluateTca>[0],
      new NodeSha256Hasher(),
    )
    expect(reproduced).toEqual(golden.document)
  })
  it('979의 금액·원문·입력 manifest·지문을 보관한 엔진으로 재현한다', async () => {
    const data = input(),
      hasher = new NodeSha256Hasher()
    const archived = await reproduceTcaForArtifact(identity, data, hasher)
    const current = await evaluateTca(data, hasher)
    expect(ARCHIVED_979_TCA_ARTIFACT_HASH).toBe(identity.engineArtifactHash)
    expect(archived.result).toEqual(current.result)
    expect(archived.engineArtifactHash).toBe(identity.engineArtifactHash)
    expect(archived.scenario).toEqual(current.scenario)
  })

  it.each([
    { ...identity, engineArtifactHash: '0'.repeat(64) },
    { ...identity, engineVersion: 'tca-future' },
    { ...identity, policyVersion: 'tca-future' },
    { ...identity, version: 4 },
  ])('미등록된 정확 버전 조합으로 최신 엔진을 호출하지 않는다: %j', async (unsupported) => {
    await expect(
      reproduceTcaForArtifact(unsupported, input(), new NodeSha256Hasher()),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })

  it('archive에도 위조된 원장 payloadHash를 전달하면 재현을 거부한다', async () => {
    const data = input()
    await expect(
      reproduceTcaForArtifact(
        identity,
        { ...data, ledger: { ...data.ledger, payloadHash: '0'.repeat(64) } },
        new NodeSha256Hasher(),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
