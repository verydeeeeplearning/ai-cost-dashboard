import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
const frozenBundleHash = '8546101a88d1be0cd003c8bc50b9fd04358dad32772a4a2bb3c8a272b7a6c5ed'
const frozenHash = 'b93c41f9a1e1924a2eb912c48c45b310edeafc79ccc05e8afcfcda469756a066'
const archiveDirectory = resolve(root, 'src/infrastructure/tca/archives')
const metadataPath = resolve(archiveDirectory, 'legacy-projection-b93c41.json')
const bundlePath = resolve(archiveDirectory, 'legacy-projection-b93c41.mjs')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
const bridge = `import { replayFixedLegacyPlan } from './src/application/tca/legacy-plan-replay.ts'
import { buildLegacyPlanProjection } from './src/application/tca/build-legacy-plan-projection.ts'
import { projectLegacyPlanCostLines } from './src/application/tca/project-legacy-plan-cost-lines.ts'
import { Money } from './src/domain/value-objects/money.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
// 서버의 typed port/strict parser 객체만 보관 엔진의 값 객체로 복원한다. 문자열을 추측하지 않는다.
function typed(value) {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Decimal || value instanceof Money) return value
  if (value.constructor?.name === 'Decimal' && typeof value.toString === 'function') return Decimal.parse(value.toString())
  if (value.constructor?.name === 'Money' && value.amount?.constructor?.name === 'Decimal') return Money.of(Decimal.parse(value.amount.toString()), value.currency)
  if (value instanceof Date) return new Date(value)
  if (Array.isArray(value)) return value.map(typed)
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, typed(item)]))
}
function port(value) {
  if (value === undefined) return undefined
  return new Proxy(value, { get(target, key) {
    const item = Reflect.get(target, key)
    return typeof item === 'function' ? async (...args) => typed(await item.apply(target, args)) : typed(item)
  } })
}
export async function replayArchivedLegacyPlan(scope, source, selection, deps) {
  const bound = { ...deps, referenceData: port(deps.referenceData), benchmarks: port(deps.benchmarks), candidates: port(deps.candidates), ...(deps.modelPerformance ? { modelPerformance: port(deps.modelPerformance) } : {}) }
  return replayFixedLegacyPlan(scope, source, selection, bound)
}
export async function buildArchivedLegacyPlanProjection(source, replay, input, hasher) {
  return buildLegacyPlanProjection(typed(source), typed(replay), input, hasher)
}
export async function projectArchivedLegacyPlanCostLines(projection, boundary, periodIds, server) {
  return projectLegacyPlanCostLines(typed(projection), typed(boundary), periodIds, server)
}
`

if (isMain && process.argv.includes('--write')) {
  try {
    await readFile(metadataPath)
    throw new Error('보관된 엔진은 덮어쓰지 않는다. 새 아티팩트는 별도 경로에 추가해야 한다.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const manifest = JSON.parse(
    await readSource(resolve(root, 'src/application/tca/legacy-plan-projection-artifact.json')),
  )
  if (manifest.artifactHash !== frozenHash) throw new Error('b93c41 원본만 보관할 수 있다.')
  const generatorSource = await readSource(
    resolve(root, 'scripts/legacy-plan-projection-artifact.mjs'),
  )
  if (sha(generatorSource) !== manifest.generatorHash) throw new Error('원본 생성기 해시 불일치')
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, 'b93c41-'))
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
        format: 'ai-cost-dashboard/legacy-plan-projection-archive',
        version: 1,
        engineVersion: 'legacy-projection-1.0.0',
        policyVersion: 'native-plan-bridge/1',
        documentVersion: 1,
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

export function verifyLegacyProjectionArchive(archive, bundle) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/legacy-plan-projection-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'legacy-projection-1.0.0' ||
    archive.policyVersion !== 'native-plan-bridge/1' ||
    archive.documentVersion !== 1 ||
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
  const count = verifyLegacyProjectionArchive(archive, await readSource(bundlePath))
  process.stdout.write(
    `TC archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
