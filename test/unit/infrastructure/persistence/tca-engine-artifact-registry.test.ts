import { describe, expect, it } from 'vitest'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TCA_ENGINE_VERSION, TCA_POLICY_VERSION } from '@/application/tca/documents'
import {
  ARCHIVED_TCA_ARTIFACT_HASH,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { fixture } from '../../domain/tca/ledger-fixture'
import { syntheticScenario } from '../../../support/application'
import golden from '../../../support/fixtures/tca-a57e3c-record.json'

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
  engineArtifactHash: 'a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1',
}

describe('고정 TC 엔진의 유한 아티팩트 선택', () => {
  it('응답시간 추가 전 449971 결과를 해당 보관 엔진으로 재현한다', async () => {
    const original = {
      ...identity,
      engineArtifactHash: '449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447',
    }
    const hasher = new NodeSha256Hasher()
    const old = await reproduceTcaForArtifact(original, input(), hasher)
    expect(old.engineArtifactHash).toBe(original.engineArtifactHash)
    expect(old.result).toEqual((await evaluateTca(input(), hasher)).result)
    expect(await reproduceTcaForArtifact(original, input(), hasher)).toEqual(old)
  })
  it('공개 임금 적용 전 b37661의 산식을 보관한 원문으로 재현한다', async () => {
    const archived = await reproduceTcaForArtifact(
      {
        ...identity,
        engineArtifactHash: 'b376610380b918c5be8a91f334d9fad9d9cce5e24dcc409c1534e644b2156ac8',
      },
      input(),
      new NodeSha256Hasher(),
    )
    expect(archived.engineArtifactHash).toBe(
      'b376610380b918c5be8a91f334d9fad9d9cce5e24dcc409c1534e644b2156ac8',
    )
    expect(archived.result).toEqual((await evaluateTca(input(), new NodeSha256Hasher())).result)
  })
  it('최적화 전 골든 원문의 입력해시·결과해시·지문·전체 JSON을 그대로 복원한다', async () => {
    const reproduced = await reproduceTcaForArtifact(
      golden.identity,
      golden.fixed as unknown as Parameters<typeof evaluateTca>[0],
      new NodeSha256Hasher(),
    )
    expect(reproduced).toEqual(golden.document)
  })
  it('a57e3c의 금액·원문·입력 manifest·지문을 보관한 엔진으로 재현한다', async () => {
    const data = input(),
      hasher = new NodeSha256Hasher()
    const archived = await reproduceTcaForArtifact(identity, data, hasher)
    const current = await evaluateTca(data, hasher)
    expect(ARCHIVED_TCA_ARTIFACT_HASH).toBe(identity.engineArtifactHash)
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
