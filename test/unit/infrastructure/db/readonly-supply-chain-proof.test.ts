import { afterEach, expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { verifyReadonlySupplyChainProof } from '@/infrastructure/db/readonly-supply-chain-proof'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import * as registry from '@/infrastructure/enterprise/supply-chain-engine-registry'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())

async function fixture() {
  const hasher = new NodeSha256Hasher()
  const source = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const input = await createSupplyChainDraftInput(hasher, source, {
    engineArtifactHash: SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH,
    scenarioIds: [],
    scenarioSelection: 'explicit',
  })
  const document = await createSupplyChainComparison(hasher, source)
  const database = { execute: vi.fn(async () => ({ rows: [] })) } as unknown as PlatformDatabase
  // 실제 등록 엔진은 실행하고 재현 함수 호출만 관찰합니다.
  const reproduce = vi.spyOn(registry, 'reproduceSupplyChainAtArtifact')
  return { input, document, database, reproduce }
}

it('같은 RO snapshot의 동일한 전체 입력·문서는 동시 재현을 공유합니다', async () => {
  const f = await fixture()
  const snapshot = createReadonlyQuerySnapshot(f.database)
  try {
    await Promise.all([
      verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document),
      verifyReadonlySupplyChainProof(
        snapshot.database,
        structuredClone(f.input),
        structuredClone(f.document),
      ),
    ])
    expect(f.reproduce).toHaveBeenCalledTimes(1)
    expect(f.reproduce).toHaveBeenCalledWith(f.input, f.document, expect.any(NodeSha256Hasher))
  } finally {
    snapshot.close()
  }
})

it('안건 ID·주장 hash가 같아도 입력·문서 변조와 실패를 이전 성공으로 숨기지 않습니다', async () => {
  const f = await fixture()
  const snapshot = createReadonlyQuerySnapshot(f.database)
  try {
    await verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document)
    const input = structuredClone(f.input)
    Reflect.set(input.canonicalInput.alternatives[0]!, 'name', '변경한 고정 대안')
    expect(input.sourceManifestHash).toBe(f.input.sourceManifestHash)
    for (let attempt = 0; attempt < 2; attempt++)
      await expect(
        verifyReadonlySupplyChainProof(snapshot.database, input, f.document),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.reproduce).toHaveBeenCalledTimes(3)
    const document = structuredClone(f.document)
    Reflect.set(document.rows[0]!, 'name', '변경한 고정 결과')
    expect(document.projectionHash).toBe(f.document.projectionHash)
    await expect(
      verifyReadonlySupplyChainProof(snapshot.database, f.input, document),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.reproduce).toHaveBeenCalledTimes(4)
    await verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document)
    expect(f.reproduce).toHaveBeenCalledTimes(4)
  } finally {
    snapshot.close()
  }
})

it('계산 본문이 같아도 상위 scope와 엔진 pin을 키에서 생략하지 않습니다', async () => {
  const f = await fixture()
  const snapshot = createReadonlyQuerySnapshot(f.database)
  try {
    await verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document)
    // 상위 scope의 적합성 검사는 저장소가 맡으며 이 helper는 고정 계산만 재현합니다.
    await verifyReadonlySupplyChainProof(
      snapshot.database,
      { ...f.input, organizationId: uid(999) },
      f.document,
    )
    await verifyReadonlySupplyChainProof(
      snapshot.database,
      { ...f.input, dataMode: 'customer' },
      f.document,
    )
    expect(f.reproduce).toHaveBeenCalledTimes(3)
    await expect(
      verifyReadonlySupplyChainProof(
        snapshot.database,
        { ...f.input, engineArtifactHash: 'f'.repeat(64) },
        f.document,
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    expect(f.reproduce).toHaveBeenCalledTimes(4)
  } finally {
    snapshot.close()
  }
})

it('일반·쓰기 DB와 새 snapshot은 재현을 다시 수행하고 종료한 snapshot은 거부합니다', async () => {
  const f = await fixture()
  await verifyReadonlySupplyChainProof(f.database, f.input, f.document)
  await verifyReadonlySupplyChainProof(f.database, f.input, f.document)
  expect(f.reproduce).toHaveBeenCalledTimes(2)
  const first = createReadonlyQuerySnapshot(f.database)
  await verifyReadonlySupplyChainProof(first.database, f.input, f.document)
  first.close()
  await expect(verifyReadonlySupplyChainProof(first.database, f.input, f.document)).rejects.toThrow(
    'Readonly snapshot closed',
  )
  expect(f.reproduce).toHaveBeenCalledTimes(3)
  const next = createReadonlyQuerySnapshot(f.database)
  try {
    await verifyReadonlySupplyChainProof(next.database, f.input, f.document)
    expect(f.reproduce).toHaveBeenCalledTimes(4)
  } finally {
    next.close()
  }
})

it('volatile SQL이 snapshot을 비우면 같은 입력·문서의 재현도 다시 수행합니다', async () => {
  const f = await fixture()
  const snapshot = createReadonlyQuerySnapshot(f.database)
  try {
    await verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document)
    await snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
    await verifyReadonlySupplyChainProof(snapshot.database, f.input, f.document)
    expect(f.reproduce).toHaveBeenCalledTimes(2)
  } finally {
    snapshot.close()
  }
})
