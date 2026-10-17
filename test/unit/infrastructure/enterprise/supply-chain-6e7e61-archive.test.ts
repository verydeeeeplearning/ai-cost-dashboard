import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import {
  formatPinArchiveProfiles,
  verifyFormatPinArchive,
} from '../../../../scripts/archive-token-supply-chain-format-pins.mjs'
import * as supplyDraft from '@/application/enterprise/supply-chain-draft'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { sensitivityHasher } from '../../../support/decision-sensitivity'

const name = 'supply-chain-6e7e61'
const artifactHash = '6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382'
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
afterEach(() => vi.restoreAllMocks())

it('72개 원문을 가리키는 6e7e61을 별도 보존 profile로 지원합니다', () => {
  expect(formatPinArchiveProfiles.find((profile) => profile.name === name)).toMatchObject({
    family: 'supply-chain',
    artifactHash,
    manifest: 'src/application/enterprise/supply-chain-engine-artifact.json',
  })
})

it('현재 핀과 같아도 과거 6e7e61은 실제 보관 엔진으로 재현하고 live 계산을 호출하지 않습니다', async () => {
  const raw = await readFile('test/support/fixtures/supply-chain-6e7e61-replay.json', 'utf8')
  expect(Buffer.byteLength(raw)).toBe(16890)
  expect(sha(raw)).toBe('f20471236355bff56944e4d75675e9292927be55b2ae5410732552456659b55d')
  const fixture: {
    readonly engineArtifactHash: string
    readonly input: DecisionSupplyChainDraftInput
    readonly result: SupplyChainComparisonDto
    readonly inputHash: string
    readonly resultHash: string
  } = JSON.parse(raw)
  const input = fixture.input
  const document = fixture.result
  expect(fixture.engineArtifactHash).toBe(artifactHash)
  expect(input.engineArtifactHash).toBe(artifactHash)
  expect(sha(canonicalJson(input))).toBe(fixture.inputHash)
  expect(sha(canonicalJson(document))).toBe(fixture.resultHash)
  const before = JSON.stringify(document)
  const live = vi.spyOn(supplyDraft, 'reproduceSupplyChainComparison').mockImplementation(() => {
    throw new Error('과거 핀의 보관 엔진이 필요합니다.')
  })
  expect(await reproduceSupplyChainAtArtifact(input, document, sensitivityHasher)).toEqual(document)
  expect(live).not.toHaveBeenCalled()
  expect(JSON.stringify(document)).toBe(before)
})

it('다른 archive의 metadata와 bundle hash를 함께 바꿔도 6e7e61으로 위장하지 않습니다', async () => {
  const base = 'src/infrastructure/enterprise/archives/supply-chain-f0536f'
  const metadata = JSON.parse(await readFile(`${base}.json`, 'utf8'))
  const bundle = (await readFile(`${base}.mjs`, 'utf8')) + '\nvoid "FORGED_ARCHIVE";\n'
  const declaration = await readFile(`${base}.d.mts`, 'utf8')
  expect(() =>
    verifyFormatPinArchive(
      name,
      { ...metadata, artifactHash, bundleHash: sha(bundle) },
      bundle,
      declaration,
    ),
  ).toThrow()
})

it('72개 원raw 원문과 독립 bundle SHA를 실제 보존 산출물에 대사합니다', async () => {
  const base = `src/infrastructure/enterprise/archives/${name}`
  const archive = JSON.parse(await readFile(`${base}.json`, 'utf8'))
  const bundle = await readFile(`${base}.mjs`, 'utf8')
  const declaration = await readFile(`${base}.d.mts`, 'utf8')
  expect(sha(bundle)).toBe('8d7365c363da8fe3db3e64ce4dc43cd6b321aa2389f9da583ef92a5eec88cc7d')
  expect(verifyFormatPinArchive(name, archive, bundle, declaration)).toBe(72)
})

it('6e7e61 metadata의 bundleHash까지 바꾼 자기 일치 위조를 거부합니다', async () => {
  const base = `src/infrastructure/enterprise/archives/${name}`
  const archive = JSON.parse(await readFile(`${base}.json`, 'utf8'))
  const bundle = (await readFile(`${base}.mjs`, 'utf8')) + '\nvoid "FORGED_ARCHIVE";\n'
  const declaration = await readFile(`${base}.d.mts`, 'utf8')
  expect(() =>
    verifyFormatPinArchive(name, { ...archive, bundleHash: sha(bundle) }, bundle, declaration),
  ).toThrow()
})

it('6e7e61 source text·raw bytes·해시를 함께 바꿔도 원래 manifest로 인정하지 않습니다', async () => {
  const base = `src/infrastructure/enterprise/archives/${name}`
  const archive = JSON.parse(await readFile(`${base}.json`, 'utf8'))
  const source = archive.sources[0]
  source.rawText += '\n// 위조\n'
  source.text = source.rawText.replace(/\r\n?/g, '\n')
  source.rawHash = sha(source.rawText)
  source.rawBytes = Buffer.byteLength(source.rawText)
  archive.manifest.files[0].sha256 = sha(source.text)
  archive.manifest.files[0].bytes = Buffer.byteLength(source.text)
  const bundle = await readFile(`${base}.mjs`, 'utf8')
  const declaration = await readFile(`${base}.d.mts`, 'utf8')
  expect(() => verifyFormatPinArchive(name, archive, bundle, declaration)).toThrow()
})
