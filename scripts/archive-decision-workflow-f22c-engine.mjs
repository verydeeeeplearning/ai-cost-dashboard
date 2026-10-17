import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
const frozenBundleHash = '44832dbd8bc16b0955f56d05006eb3a85df245b6f3163bfad498fe10e2c6efdc'
const frozenHash = 'f22c72c21c7a7b1e5ef1d14667b62f1af87a1b820cd348722a869b8a4f24d2d6'
const frozenIdentityHash = '7c114221bbdf589b84a7b8afa0c2e21d7f3459d0c1cebe2186a5c3ea408fdc6f'
const archiveDirectory = resolve(root, 'src/infrastructure/enterprise/archives')
const metadataPath = resolve(archiveDirectory, 'decision-workflow-f22c.json')
const bundlePath = resolve(archiveDirectory, 'decision-workflow-f22c.mjs')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
const bridge = `import { evaluateFixedDecisionWorkflow } from './src/application/enterprise/use-cases/evaluate-decision-workflow.ts'
import { Money } from './src/domain/value-objects/money.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
const money = value => Money.of(Decimal.parse(value.amount.toString()), value.currency)
const cost = value => value.status === 'calculated' ? { ...value, value: money(value.value) } : value.status === 'unknown' && value.knownPartial !== undefined ? { ...value, knownPartial: money(value.knownPartial) } : value
export const evaluateArchivedDecisionWorkflow = (input, hasher) => evaluateFixedDecisionWorkflow({ ...input, alternatives: input.alternatives.map(alternative => ({ ...alternative, components: alternative.components.map(component => ({ ...component, costLines: component.costLines.map(line => ({ ...line, cost: cost(line.cost) })) })) })) }, hasher)
`

if (isMain && process.argv.includes('--write')) {
  try {
    await readFile(metadataPath)
    throw new Error('보관된 엔진은 덮어쓰지 않는다. 새 아티팩트는 별도 경로에 추가해야 한다.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const manifest = JSON.parse(
    await readSource(
      resolve(root, 'src/application/enterprise/decision-workflow-engine-artifact.json'),
    ),
  )
  if (manifest.artifactHash !== frozenHash)
    throw new Error('f22c workflow 원본만 보관할 수 있습니다.')
  const generatorSource = await readSource(resolve(root, 'scripts/decision-workflow-artifact.mjs'))
  if (sha(generatorSource) !== manifest.generatorHash) throw new Error('원본 생성기 해시 불일치')
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, 'decision-workflow-f22c-'))
  const sources = []
  for (const entry of manifest.files) {
    if (!entry.path.startsWith('src/') || entry.path.includes('..'))
      throw new Error('아카이브 경로가 범위를 벗어났다.')
    let text = await readSource(resolve(root, entry.path))
    if (sha(text) !== entry.sha256 || Buffer.byteLength(text) !== entry.bytes) {
      // 현재 공유 모델이 바뀌었으므로 해시가 같은 보존 원문만 복원합니다.
      if (
        ![
          'src/domain/enterprise/alternative.ts',
          'src/domain/enterprise/decision-case.ts',
        ].includes(entry.path)
      )
        throw new Error(`보존 원문이 필요한 경로: ${entry.path}`)
      text = await readSource(
        resolve(root, '.data/integration-engine-archive/decision-analysis-f999-ork0Zd', entry.path),
      )
    }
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
    banner: { js: `/** Generated immutable decision workflow archive: ${frozenHash}. */` },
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
        format: 'ai-cost-dashboard/decision-workflow-engine-archive',
        version: 1,
        engineVersion: 'decision-workflow/1',
        policyVersion: 'fixed-input-replay/1',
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

export function verifyDecisionWorkflowArchive(archive, bundle) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/decision-workflow-engine-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'decision-workflow/1' ||
    archive.policyVersion !== 'fixed-input-replay/1' ||
    archive.documentVersion !== 1 ||
    artifactHash !== frozenHash ||
    archive.artifactHash !== frozenHash ||
    sha(JSON.stringify(identity)) !== frozenHash ||
    sha(archive.generatorSource) !== archive.manifest.generatorHash ||
    sha(archive.bridge) !== archive.bridgeHash ||
    sha(archive.identitySource) !== frozenIdentityHash ||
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
  const count = verifyDecisionWorkflowArchive(archive, await readSource(bundlePath))
  process.stdout.write(
    `Decision workflow archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
