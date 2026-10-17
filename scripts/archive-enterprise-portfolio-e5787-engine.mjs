import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
const frozenBundleHash = '5298c27138f9f7df3420a99a457ddca27ebc2aebe75c3605810b3b4a29d5f201'
const frozenHash = 'e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293'
const frozenIdentityHash = '8b832d813ec33833c62e9c68e7170dac27b9f987506e2dbdca42e9a35a9825d2'
const archiveDirectory = resolve(root, 'src/infrastructure/enterprise/archives')
const metadataPath = resolve(archiveDirectory, 'enterprise-portfolio-e5787.json')
const bundlePath = resolve(archiveDirectory, 'enterprise-portfolio-e5787.mjs')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
const bridge = `import { evaluatePortfolioReview } from './src/application/enterprise/use-cases/evaluate-portfolio.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
import { Money } from './src/domain/value-objects/money.ts'
const money = value => Money.of(Decimal.parse(value.amount.toString()), value.currency)
const cost = value => value.status === 'calculated' ? { ...value, value: money(value.value) } : value.status === 'unknown' && value.knownPartial !== undefined ? { ...value, knownPartial: money(value.knownPartial) } : value
const lines = values => values.map(line => ({ ...line, cost: cost(line.cost) }))
export function evaluateArchivedPortfolioReview(input, hasher) {
  return evaluatePortfolioReview({ ...input,
    portfolio: { ...input.portfolio, constraints: input.portfolio.constraints.map(constraint => ['cash','period_cost','commitment'].includes(constraint.kind) && constraint.limit !== null ? { ...constraint, limit: money(constraint.limit) } : constraint) },
    alternatives: input.alternatives.map(alternative => ({ ...alternative, components: alternative.components.map(component => ({ ...component, costLines: lines(component.costLines) })) })),
    resources: input.resources.map(resource => ({ ...resource, costLines: lines(resource.costLines) })),
  }, hasher)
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
    await readSource(resolve(root, 'src/application/enterprise/portfolio-engine-artifact.json')),
  )
  if (manifest.artifactHash !== frozenHash)
    throw new Error('e5787 portfolio 원본만 보관할 수 있습니다.')
  const generatorSource = await readSource(resolve(root, 'scripts/portfolio-engine-artifact.mjs'))
  if (sha(generatorSource) !== manifest.generatorHash) throw new Error('원본 생성기 해시 불일치')
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, 'enterprise-portfolio-e5787-'))
  const sources = []
  for (const entry of manifest.files) {
    if (!entry.path.startsWith('src/') || entry.path.includes('..'))
      throw new Error('아카이브 경로가 범위를 벗어났다.')
    let text = await readSource(resolve(root, entry.path))
    if (sha(text) !== entry.sha256 || Buffer.byteLength(text) !== entry.bytes) {
      // 현재 공유 모델이 바뀌었으므로 해시가 같은 보존 원문만 복원합니다.
      if (
        ['src/domain/enterprise/alternative.ts', 'src/domain/enterprise/decision-case.ts'].includes(
          entry.path,
        )
      )
        text = await readSource(
          resolve(
            root,
            '.data/integration-engine-archive/decision-analysis-f999-ork0Zd',
            entry.path,
          ),
        )
      else if (
        [
          'src/application/enterprise/use-cases/evaluate-portfolio.ts',
          'src/application/enterprise/mappers/portfolio-workflow-costs.ts',
        ].includes(entry.path)
      )
        text = await readSource(
          resolve(
            root,
            'output/enterprise-decision-implementation-20261010/i21-e5787-original-source',
            entry.path,
          ),
        )
      else throw new Error(`보존 원문이 필요한 경로: ${entry.path}`)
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
    banner: { js: `/** Generated immutable enterprise portfolio archive: ${frozenHash}. */` },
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
        format: 'ai-cost-dashboard/portfolio-engine-archive',
        version: 1,
        engineVersion: 'enterprise-portfolio-2.0.0',
        policyVersion: 'fixed-input-replay/1',
        documentVersion: 2,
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

export function verifyPortfolioE5787Archive(archive, bundle) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/portfolio-engine-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'enterprise-portfolio-2.0.0' ||
    archive.policyVersion !== 'fixed-input-replay/1' ||
    archive.documentVersion !== 2 ||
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
  const count = verifyPortfolioE5787Archive(archive, await readSource(bundlePath))
  process.stdout.write(
    `Enterprise portfolio archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
