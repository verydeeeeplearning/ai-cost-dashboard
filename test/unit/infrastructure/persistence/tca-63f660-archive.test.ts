import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { evaluateTca } from '@/application/tca/evaluate-tca'
import { reproduceTcaForArtifact } from '@/infrastructure/tca/engine-artifact-registry'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { selectEnterprisePublicBenchmarkObservations } from '@/domain/enterprise/public-evidence-observation'
import { readTcaPublicTailLatency } from '@/application/tca/public-tail-latency'
import {
  frozenHash,
  prepareTcaArchiveSourceProof,
  verifyTcaArchive,
  verifyTcaArchiveSourceProof,
  type TcaArchiveSourceProof,
} from '../../../../scripts/archive-tca-63f660-engine.mjs'
import { fixture } from '../../domain/tca/ledger-fixture'
import { syntheticScenario } from '../../../support/application'

const live = vi.hoisted(() => ({
  evaluate: vi.fn(() => {
    throw new Error('최신 엔진 호출 금지')
  }),
  normalize: vi.fn(() => {
    throw new Error('최신 정규화 호출 금지')
  }),
}))
vi.mock('@/application/tca/evaluate-tca', () => ({
  evaluateTca: live.evaluate,
  normalizeTcaScenario: live.normalize,
}))
const archivePath = 'src/infrastructure/tca/archives/tca-63f660.json'
const bundlePath = 'src/infrastructure/tca/archives/tca-63f660.mjs'
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const lf = (text: string) => text.replace(/\r\n?/g, '\n')
async function proof(): Promise<TcaArchiveSourceProof> {
  return existsSync(archivePath)
    ? JSON.parse(readFileSync(archivePath, 'utf8'))
    : prepareTcaArchiveSourceProof()
}
async function archivedEngine() {
  const archive = await proof()
  const bundle = lf(readFileSync(bundlePath, 'utf8'))
  expect(verifyTcaArchive(archive, bundle)).toBe(66)
  return import(pathToFileURL(resolve(bundlePath)).href) as Promise<{
    evaluateArchivedTca: typeof evaluateTca
  }>
}
function input(): Parameters<typeof evaluateTca>[0] {
  const source = fixture()
  const boundary = { ...source.boundary, payloadHash: computeTcaRevisionHash(source.boundary) }
  const ledgerSource = {
    ...source.ledger,
    lines: source.ledger.lines.map((line) => ({
      ...line,
      payloadHash: computeTcaRevisionHash(line),
    })),
  }
  const ledger = { ...ledgerSource, payloadHash: computeTcaRevisionHash(ledgerSource) }
  return {
    boundary,
    ledger,
    input: {
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        organizationId: boundary.organizationId,
        dataMode: boundary.dataMode,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
      },
    },
  }
}
const identity = {
  version: 3,
  engineVersion: 'tca-1.0.0',
  policyVersion: 'tca-recognition/1',
  engineArtifactHash: frozenHash,
}

describe('63f66 TC 원문 보존과 독립 재현', () => {
  beforeEach(() => vi.clearAllMocks())
  it('66개 원문과 복원한 두 파일의 실제 SHA·bytes를 원래 manifest에 대사한다', async () => {
    const archive = await proof()
    expect(verifyTcaArchiveSourceProof(archive)).toBe(66)
    for (const [path, hash, bytes] of [
      [
        'src/domain/enterprise/alternative.ts',
        'c9f221e8f4c1595deea858e37bad069aff0513501db6756cdfe9732a49296501',
        12431,
      ],
      [
        'src/domain/enterprise/decision-case.ts',
        '32c0ff52d58761cebd23fbdcdf2a64c8918c4019b71bf37ed825d0b5ae1c6051',
        10365,
      ],
    ] as const) {
      const source = archive.sources.find((entry) => entry.path === path)!
      expect([sha(source.text), Buffer.byteLength(source.text)]).toEqual([hash, bytes])
    }
  })
  it('source와 manifest의 SHA를 함께 위조해도 원래 artifact로 인정하지 않는다', async () => {
    const archive = structuredClone(await proof())
    archive.sources[0]!.text += '\n// 위조\n'
    archive.manifest.files[0]!.sha256 = sha(archive.sources[0]!.text)
    archive.manifest.files[0]!.bytes = Buffer.byteLength(archive.sources[0]!.text)
    expect(() => verifyTcaArchiveSourceProof(archive)).toThrow()
  })
  it.each(['identitySource', 'generatorSource', 'bridge'] as const)(
    '%s 원문을 자체 metadata와 함께 위조해도 거부한다',
    async (field) => {
      const archive = structuredClone(await proof())
      archive[field] += '\n// 위조\n'
      if (field === 'bridge') archive.bridgeHash = sha(archive.bridge)
      if (field === 'generatorSource') archive.manifest.generatorHash = sha(archive.generatorSource)
      expect(() => verifyTcaArchiveSourceProof(archive)).toThrow()
    },
  )
  it('실행 묶음과 metadata SHA를 같이 바꿔도 독립 bundle pin으로 거부한다', async () => {
    const archive = await proof()
    const bundle = lf(readFileSync(bundlePath, 'utf8'))
    expect(verifyTcaArchive(archive, bundle)).toBe(66)
    const forged = bundle + '\nvoid "위조";\n'
    expect(() => verifyTcaArchive({ ...archive, bundleHash: sha(forged) }, forged)).toThrow()
  })
  it('최신 엔진을 차단한 상태에서 등록된 old63 원문·금액·지문 전체를 재현한다', async () => {
    const engine = await archivedEngine(),
      fixed = input(),
      hasher = new Sha256Hasher()
    const expected = await engine.evaluateArchivedTca(fixed, hasher)
    expect(expected.engineArtifactHash).toBe(frozenHash)
    expect(await reproduceTcaForArtifact(identity, fixed, hasher)).toEqual(expected)
    expect(parseTcaResultDocument(expected)).toEqual(expected)
    expect(live.evaluate).not.toHaveBeenCalled()
    expect(live.normalize).not.toHaveBeenCalled()
  })
  it('old63 공개 p99 원문·권리 미확인·공동분모 비승격을 그대로 읽는다', async () => {
    const engine = await archivedEngine(),
      fixed = input(),
      hasher = new Sha256Hasher()
    const reader = new FixedEnterprisePublicObservationReader()
    const reference = await reader.readFixed('inferencex-observed-2026-10-05')
    if (!reference) throw new Error('고정 공개 표본이 필요하다')
    const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
    const row = selectEnterprisePublicBenchmarkObservations(reference.rows, target).selected[0]!
    const request = {
      revisionId: reference.revisionId,
      normalizedHash: reference.normalizedHash,
      rowId: row.id,
      ...target,
      limits: {
        ttft: { value: '800', unit: 'ms' as const },
        itl: { value: '70', unit: 'ms' as const },
      },
    }
    const document = await engine.evaluateArchivedTca(
      {
        ...fixed,
        input: { ...fixed.input, tca: { ...fixed.input.tca, publicTailLatency: request } },
        publicTailLatency: await readTcaPublicTailLatency(reader, request),
      },
      hasher,
    )
    const baseline = await engine.evaluateArchivedTca(fixed, hasher)
    expect(parseTcaResultDocument(document)).toEqual(document)
    expect(document.result.publicTailLatency).toMatchObject({
      source: { rights: 'unconfirmed' },
      jointSuccessRate: null,
      customerQualityConfirmed: false,
      publicationAllowed: false,
    })
    expect(document.result.total).toEqual(baseline.result.total)
    expect(document.result.unitCost).toEqual(baseline.result.unitCost)
  })
  it('알려지지 않은 artifact는 old63이나 최신 엔진으로 대체하지 않는다', async () => {
    await expect(
      reproduceTcaForArtifact(
        { ...identity, engineArtifactHash: '0'.repeat(64) },
        input(),
        new Sha256Hasher(),
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    expect(live.evaluate).not.toHaveBeenCalled()
  })
})
