import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'
import { caseRevision, makeAlternative } from '../unit/domain/enterprise/decision-fixtures'

const artifactHash = '6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382'
const sha = (value: string) => createHash('sha256').update(value).digest('hex')
async function capture() {
  const manifest = JSON.parse(
    await readFile('src/application/enterprise/supply-chain-engine-artifact.json', 'utf8'),
  )
  const { artifactHash: manifestHash, ...identity } = manifest
  if (
    manifestHash !== artifactHash ||
    String(SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH) !== artifactHash ||
    sha(JSON.stringify(identity)) !== artifactHash
  )
    throw new Error('현재 6e7e61 원문에서만 새 재현 fixture를 캡처합니다.')
  for (const entry of manifest.files) {
    const text = (await readFile(entry.path, 'utf8')).replace(/\r\n?/g, '\n')
    if (sha(text) !== entry.sha256 || Buffer.byteLength(text) !== entry.bytes)
      throw new Error(`캡처 전 원문이 바뀌었습니다: ${entry.path}`)
  }
  const source = {
    contractVersion: 'token-supply-chain/1',
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const hasher = { sha256Hex: async (value: string) => sha(value) }
  const input = await createSupplyChainDraftInput(hasher, source, {
    engineArtifactHash: artifactHash,
    scenarioIds: [],
    scenarioSelection: 'explicit',
  })
  const result = await createSupplyChainComparison(hasher, source)
  if (
    input.engineArtifactHash !== artifactHash ||
    input.sourceManifestHash !== result.sourceManifestHash
  )
    throw new Error('원본 입력과 결과의 계산 핀이 다릅니다.')
  const packet = {
    format: 'supply-chain-archive-replay-fixture/1',
    purpose: 'pure-calculation-replay-not-stored-approval-or-customer-observation',
    syntheticDependency: true,
    actualCustomerData: false,
    engineArtifactHash: artifactHash,
    input,
    result,
    inputHash: sha(canonicalJson(input)),
    resultHash: sha(canonicalJson(result)),
  }
  const path = 'test/support/fixtures/supply-chain-6e7e61-replay.json'
  const text = JSON.stringify(packet, null, 2) + '\n'
  await writeFile(path, text, { flag: 'wx' })
  process.stdout.write(
    JSON.stringify({
      path,
      bytes: Buffer.byteLength(text),
      sha256: sha(text),
      inputHash: packet.inputHash,
      resultHash: packet.resultHash,
    }) + '\n',
  )
}
void capture().catch((error: unknown) => {
  process.stderr.write(String(error) + '\n')
  process.exitCode = 1
})
