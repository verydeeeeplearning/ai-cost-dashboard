import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
const frozenBundleHash = '7a0fa29a09b1dd919b7089193da85618d8596d64dbd6ae70d41d007e1a655a07'
const frozenHash = 'a9065b954d6d256d6a8f87edf749da0d70d6f1652f275ce8dc10c659c7050e9c'
const archiveDirectory = resolve(root, 'src/infrastructure/tca/archives')
const metadataPath = resolve(archiveDirectory, 'tca-a9065b.json')
const bundlePath = resolve(archiveDirectory, 'tca-a9065b.mjs')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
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

if (isMain && process.argv.includes('--write')) {
  try {
    await readFile(metadataPath)
    throw new Error('보관된 엔진은 덮어쓰지 않는다. 새 아티팩트는 별도 경로에 추가해야 한다.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const manifest = JSON.parse(
    await readSource(resolve(root, 'src/application/tca/engine-artifact.json')),
  )
  if (manifest.artifactHash !== frozenHash)
    throw new Error('가격 선택 분리 전 a9065b 원본만 보관할 수 있습니다.')
  const generatorSource = await readSource(resolve(root, 'scripts/tca-engine-artifact.mjs'))
  if (sha(generatorSource) !== manifest.generatorHash) throw new Error('원본 생성기 해시 불일치')
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, 'a9065b-'))
  const sources = []
  for (const entry of manifest.files) {
    if (!entry.path.startsWith('src/') || entry.path.includes('..'))
      throw new Error('아카이브 경로가 범위를 벗어났다.')
    let text = await readSource(resolve(root, entry.path))
    // 고정 manifest와 다른 원문은 DWI-12 전 Git에서 복구한 뒤 정확한 hash로 확인합니다.
    if (sha(text) !== entry.sha256)
      text = lf(
        execFileSync('git', ['-c', `safe.directory=${root}`, 'show', `e74bf949:${entry.path}`], {
          cwd: root,
          encoding: 'utf8',
        }),
      )
    if (sha(text) !== entry.sha256 || Buffer.byteLength(text) !== entry.bytes)
      throw new Error(`원본이 이미 변경됐다: ${entry.path}`)
    const destination = resolve(staging, entry.path)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, text)
    sources.push({ path: entry.path, text })
  }
  const identitySource = await readSource(resolve(root, manifest.excludedGeneratedIdentity))
  if (!identitySource.includes(`'${frozenHash}'`))
    throw new Error('보관 엔진의 고정 identity가 다르다.')
  await writeFile(resolve(staging, manifest.excludedGeneratedIdentity), identitySource)
  await writeFile(resolve(staging, 'archive-entry.mjs'), bridge)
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
  await mkdir(archiveDirectory, { recursive: true })
  await writeFile(bundlePath, bundle)
  await writeFile(
    metadataPath,
    JSON.stringify(
      {
        format: 'ai-cost-dashboard/tca-engine-archive',
        version: 1,
        engineVersion: 'tca-1.0.0',
        policyVersion: 'tca-recognition/1',
        documentVersion: 3,
        artifactHash: frozenHash,
        manifest,
        generatorSource,
        identitySource,
        bridge,
        bridgeHash: sha(bridge),
        compiler: { name: 'esbuild', version: esbuild.version },
        bundleHash: sha(bundle),
        sources,
      },
      null,
      2,
    ) + '\n',
  )
}

export function verifyTcaArchive(archive, bundle) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/tca-engine-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'tca-1.0.0' ||
    archive.policyVersion !== 'tca-recognition/1' ||
    archive.documentVersion !== 3 ||
    artifactHash !== frozenHash ||
    archive.artifactHash !== frozenHash ||
    sha(JSON.stringify(identity)) !== frozenHash ||
    sha(archive.generatorSource) !== archive.manifest.generatorHash ||
    sha(archive.bridge) !== archive.bridgeHash ||
    archive.bundleHash !== frozenBundleHash ||
    sha(bundle) !== frozenBundleHash ||
    archive.bridge !== bridge ||
    archive.sources.length !== archive.manifest.files.length
  )
    throw new Error('보관 엔진의 manifest·원문·실행 묶음이 변조됐다.')
  const paths = new Set()
  for (const entry of archive.manifest.files) {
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

if (isMain && !process.argv.includes('--write')) {
  const archive = JSON.parse(await readSource(metadataPath))
  const count = verifyTcaArchive(archive, await readSource(bundlePath))
  process.stdout.write(
    `TC archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
