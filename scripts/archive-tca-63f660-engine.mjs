import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { access, readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyTcaArchive as verifyDonorArchive } from './archive-tca-11a0b9-engine.mjs'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
export const frozenHash = '63f660212a7cc4428d640dd9a96fc3da4acea8a60efa371f79df1caa59f781e3'
// 보존 실행 후 실제 묶음 SHA를 독립적으로 대사하여 고정한다. 미확인 SHA로 검증하지 않는다.
const frozenBundleHash = '007d3f135b688147facb5513183d8b47b976530116ac17fb48c132f40e86d9e8'
const frozenIdentityHash = '16a6e88838fb3f1f5ee724c8ee996a5fc5e8979849c86a025105f034ac9eb3da'
const generatorHash = 'cde7512d01e73213a4b86529a713b565127fb39c59c0dd5609d1f4b095319e03'
const recoveredPaths = new Set([
  'src/domain/enterprise/alternative.ts',
  'src/domain/enterprise/decision-case.ts',
])
const archiveDirectory = resolve(root, 'src/infrastructure/tca/archives')
const metadataPath = resolve(archiveDirectory, 'tca-63f660.json')
const bundlePath = resolve(archiveDirectory, 'tca-63f660.mjs')
const declarationPath = resolve(archiveDirectory, 'tca-63f660.d.mts')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
const declaration = `import type { evaluateTca, normalizeTcaScenario } from '@/application/tca/evaluate-tca'
export const evaluateArchivedTca: typeof evaluateTca
export const normalizeArchivedTcaScenario: typeof normalizeTcaScenario
`
const bridge = `import { evaluateTca, normalizeTcaScenario } from './src/application/tca/evaluate-tca.ts'
import { Money } from './src/domain/value-objects/money.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
// 원문 DTO의 금액을 해당 보관 엔진의 클래스만으로 복원한다. 임의 객체를 Money로 추측하지 않는다.
export async function evaluateArchivedTca(input, hasher) {
  const snapshot = JSON.parse(JSON.stringify(input))
  const money = value => Money.of(Decimal.parse(value.amount), value.currency)
  const cost = value => {
    if (value.status === 'calculated') value.value = money(value.value)
    else if (value.status === 'unknown' && value.knownPartial !== undefined) value.knownPartial = money(value.knownPartial)
  }
  const line = value => {
    cost(value.originalAmount)
    if (value.rate !== null) value.rate = money(value.rate)
  }
  for (const value of snapshot.ledger.lines) line(value)
  for (const fixed of snapshot.supportBindings ?? []) {
    for (const value of fixed.sourceLedger.lines) line(value)
    line(fixed.outputLine)
    cost(fixed.calculation.result.cost)
    cost(fixed.calculation.result.base)
  }
  return evaluateTca(snapshot, hasher)
}
export const normalizeArchivedTcaScenario = normalizeTcaScenario
`

export function verifyTcaArchiveSourceProof(archive) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/tca-engine-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'tca-1.0.0' ||
    archive.policyVersion !== 'tca-recognition/1' ||
    archive.documentVersion !== 3 ||
    archive.artifactHash !== frozenHash ||
    artifactHash !== frozenHash ||
    sha(JSON.stringify(identity)) !== frozenHash ||
    archive.manifest.files.length !== 66 ||
    archive.manifest.generatorHash !== generatorHash ||
    sha(archive.generatorSource) !== generatorHash ||
    archive.manifest.excludedGeneratedIdentity !== 'src/application/tca/engine-artifact.ts' ||
    sha(archive.identitySource) !== frozenIdentityHash ||
    archive.bridge !== bridge ||
    sha(archive.bridge) !== archive.bridgeHash ||
    archive.sources.length !== 66
  )
    throw new Error('보관 엔진의 manifest·생성기·identity·bridge 원문이 다르다.')
  const paths = new Set()
  for (const entry of archive.manifest.files) {
    if (!/^src\/[A-Za-z0-9_./-]+$/.test(entry.path) || entry.path.split('/').includes('..'))
      throw new Error('보관 원문 경로가 범위를 벗어났다.')
    const source = archive.sources.find((value) => value.path === entry.path)
    if (
      !source ||
      paths.has(entry.path) ||
      sha(source.text) !== entry.sha256 ||
      Buffer.byteLength(source.text) !== entry.bytes
    )
      throw new Error(`보관 원문 해시 불일치: ${entry.path}`)
    paths.add(entry.path)
  }
  return paths.size
}

export async function prepareTcaArchiveSourceProof() {
  const manifest = JSON.parse(
    await readSource(resolve(root, 'src/application/tca/engine-artifact.json')),
  )
  const { artifactHash, ...identity } = manifest
  if (
    artifactHash !== frozenHash ||
    sha(JSON.stringify(identity)) !== frozenHash ||
    manifest.files.length !== 66 ||
    manifest.generatorHash !== generatorHash ||
    manifest.excludedGeneratedIdentity !== 'src/application/tca/engine-artifact.ts'
  )
    throw new Error('63f66 원래 manifest만 보존할 수 있다.')
  const donor = JSON.parse(await readSource(resolve(archiveDirectory, 'tca-11a0b9.json')))
  verifyDonorArchive(donor, await readSource(resolve(archiveDirectory, 'tca-11a0b9.mjs')))
  const sources = []
  for (const entry of manifest.files) {
    if (!/^src\/[A-Za-z0-9_./-]+$/.test(entry.path) || entry.path.split('/').includes('..'))
      throw new Error('보관 원문 경로가 범위를 벗어났다.')
    const text = recoveredPaths.has(entry.path)
      ? donor.sources.find((source) => source.path === entry.path)?.text
      : await readSource(resolve(root, entry.path))
    if (typeof text !== 'string') throw new Error(`보관 원문이 없다: ${entry.path}`)
    sources.push({ path: entry.path, text })
  }
  const proof = {
    format: 'ai-cost-dashboard/tca-engine-archive',
    version: 1,
    engineVersion: 'tca-1.0.0',
    policyVersion: 'tca-recognition/1',
    documentVersion: 3,
    artifactHash: frozenHash,
    manifest,
    generatorSource: await readSource(resolve(root, 'scripts/tca-engine-artifact.mjs')),
    identitySource: await readSource(resolve(root, manifest.excludedGeneratedIdentity)),
    bridge,
    bridgeHash: sha(bridge),
    sources,
  }
  verifyTcaArchiveSourceProof(proof)
  return proof
}

export function verifyTcaArchive(archive, bundle) {
  const count = verifyTcaArchiveSourceProof(archive)
  if (frozenBundleHash === null) throw new Error('실제 보존 묶음 SHA의 독립 고정이 아직 필요하다.')
  if (archive.bundleHash !== frozenBundleHash || sha(bundle) !== frozenBundleHash)
    throw new Error('보관 실행 묶음이 독립적으로 고정한 SHA와 다르다.')
  return count
}

if (isMain && process.argv.includes('--write')) {
  for (const path of [metadataPath, bundlePath, declarationPath]) {
    try {
      await access(path)
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    throw new Error('기존 보관 파일은 덮어쓰지 않는다.')
  }
  const proof = await prepareTcaArchiveSourceProof()
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, '63f660-'))
  for (const source of proof.sources) {
    const destination = resolve(staging, source.path)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, source.text, { flag: 'wx' })
  }
  await writeFile(
    resolve(staging, proof.manifest.excludedGeneratedIdentity),
    proof.identitySource,
    { flag: 'wx' },
  )
  await writeFile(resolve(staging, 'archive-entry.mjs'), bridge, { flag: 'wx' })
  const require = createRequire(import.meta.url)
  const esbuild = require(createRequire(require.resolve('vite/package.json')).resolve('esbuild'))
  const result = await esbuild.build({
    absWorkingDir: staging,
    entryPoints: ['archive-entry.mjs'],
    alias: { '@': resolve(staging, 'src') },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    metafile: true,
    banner: { js: `/** Generated immutable TC archive: ${frozenHash}. */` },
  })
  for (const output of Object.values(result.metafile.outputs))
    if (output.imports.length) throw new Error('보관 엔진은 외부 runtime import가 없어야 한다.')
  const bundle = lf(result.outputFiles[0].text)
  const archive = {
    ...proof,
    compiler: { name: 'esbuild', version: esbuild.version },
    bundleHash: sha(bundle),
  }
  verifyTcaArchiveSourceProof(archive)
  await mkdir(archiveDirectory, { recursive: true })
  await writeFile(bundlePath, bundle, { flag: 'wx' })
  await writeFile(declarationPath, declaration, { flag: 'wx' })
  await writeFile(metadataPath, JSON.stringify(archive, null, 2) + '\n', { flag: 'wx' })
  process.stdout.write(`TC archive ${frozenHash}: 66 source files, bundle ${archive.bundleHash}\n`)
}
if (isMain && !process.argv.includes('--write')) {
  const archive = JSON.parse(await readSource(metadataPath))
  const count = verifyTcaArchive(archive, await readSource(bundlePath))
  if ((await readSource(declarationPath)) !== declaration)
    throw new Error('보관 엔진 선언이 다르다.')
  process.stdout.write(
    `TC archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
