import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const directory = resolve(root, 'src/infrastructure/enterprise/archives')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
export const formatPinArchiveProfiles = [
  {
    name: 'supply-chain-f0536f',
    family: 'supply-chain',
    artifactHash: 'f0536f4a272cf243ba52ebce1baa86a49891a149a58f25f50cb98743238b0d88',
    manifest: 'src/application/enterprise/supply-chain-engine-artifact.json',
    generator: 'scripts/supply-chain-artifact.mjs',
    bridgeArchive: null,
    declaration: `import type { reproduceSupplyChainComparison } from '@/application/enterprise/supply-chain-draft'\nexport const reproduceArchivedSupplyChainComparison: typeof reproduceSupplyChainComparison\n`,
  },
  {
    name: 'decision-analysis-b7b562',
    family: 'decision-analysis',
    artifactHash: 'b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4',
    manifest: 'src/application/enterprise/decision-analysis-engine-artifact.json',
    generator: 'scripts/decision-analysis-artifact.mjs',
    bridgeArchive: 'decision-analysis-e6ea',
    declarationArchive: 'decision-analysis-e6ea',
  },
  {
    name: 'decision-workflow-5c73a4',
    family: 'decision-workflow',
    artifactHash: '5c73a454f797f0a1b54e2d8bc78356c9451179cbe5e9bb220dbf16134b88cf6a',
    manifest: 'src/application/enterprise/decision-workflow-engine-artifact.json',
    generator: 'scripts/decision-workflow-artifact.mjs',
    bridgeArchive: 'decision-workflow-f22c',
    declarationArchive: 'decision-workflow-f22c',
  },
  {
    name: 'enterprise-portfolio-bc4e16',
    family: 'portfolio',
    artifactHash: 'bc4e160fdf0b298367897cedd00c1d2a91beec2c84671051dcdf55dacfe16fbe',
    manifest: 'src/application/enterprise/portfolio-engine-artifact.json',
    generator: 'scripts/portfolio-engine-artifact.mjs',
    bridgeArchive: 'enterprise-portfolio-e5787',
    declarationArchive: 'enterprise-portfolio-e5787',
  },
  {
    name: 'decision-multi-axis-a64160',
    family: 'decision-multi-axis',
    artifactHash: 'a64160e8dc4ea2a52a6bb18b2ff577688b4f824963d70b7f746284baa28c37a8',
    manifest: 'src/application/enterprise/decision-multi-axis-engine-artifact.json',
    generator: 'scripts/decision-multi-axis-artifact.mjs',
    bridgeArchive: 'decision-multi-axis-26e4',
    declarationArchive: 'decision-multi-axis-26e4',
  },
  {
    name: 'supply-chain-6e7e61',
    family: 'supply-chain',
    artifactHash: '6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382',
    manifest: 'src/application/enterprise/supply-chain-engine-artifact.json',
    generator: 'scripts/supply-chain-artifact.mjs',
    bridgeArchive: null,
    declaration: `import type { reproduceSupplyChainComparison } from '@/application/enterprise/supply-chain-draft'\nexport const reproduceArchivedSupplyChainComparison: typeof reproduceSupplyChainComparison\n`,
  },
]
// guarded 최초 --write의 독립 bundle digest입니다.
const frozenBundles = {
  'supply-chain-6e7e61': '8d7365c363da8fe3db3e64ce4dc43cd6b321aa2389f9da583ef92a5eec88cc7d',
  'supply-chain-f0536f': '87de23c6fcb1d7432f483f68ff27cfc18f53f83700ed4c2cf424e670401080f7',
  'decision-analysis-b7b562': '0566ef00f9b9a1ee1035c6aa8f83a20f1ca658e3d95ffd98fb6ee7c834261f1d',
  'decision-workflow-5c73a4': '951cb364e28e3acdb9d48beb54b9d6a05156daba4de5d85087e760b0f49a0eca',
  'enterprise-portfolio-bc4e16': 'b0e6826fc8dcb1b374f2ec6f88eea6c2b29b4f5e7933e5225486c126d2b39104',
  'decision-multi-axis-a64160': '89298f21e9f5a8bf98531a33c00aaf639d66aaa704120818a81807d81d64b9fa',
}
async function bridgeFor(profile) {
  if (!profile.bridgeArchive)
    return `import { reproduceSupplyChainComparison } from './src/application/enterprise/supply-chain-draft.ts'\nexport const reproduceArchivedSupplyChainComparison = reproduceSupplyChainComparison\n`
  return JSON.parse(await readSource(resolve(directory, `${profile.bridgeArchive}.json`))).bridge
}
async function declarationFor(profile) {
  return (
    profile.declaration ?? readSource(resolve(directory, `${profile.declarationArchive}.d.mts`))
  )
}
async function writeOnce(path, text) {
  try {
    if ((await readFile(path, 'utf8')) !== text)
      throw new Error(`보존 파일은 덮어쓰지 않습니다: ${path}`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text, { flag: 'wx' })
  }
}
export function verifyFormatPinArchive(name, archive, bundle, declaration) {
  const profile = formatPinArchiveProfiles.find((value) => value.name === name)
  if (!profile) throw new Error('명시한 보존 핀만 지원합니다.')
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/calculation-format-pin-archive' ||
    archive.version !== 1 ||
    archive.family !== profile.family ||
    archive.artifactHash !== profile.artifactHash ||
    artifactHash !== profile.artifactHash ||
    sha(JSON.stringify(identity)) !== artifactHash ||
    sha(archive.generatorSource) !== archive.manifest.generatorHash ||
    lf(archive.generatorRawText) !== archive.generatorSource ||
    sha(archive.generatorRawText) !== archive.generatorRawHash ||
    !archive.identitySource.includes(`'${profile.artifactHash}'`) ||
    lf(archive.identityRawText) !== archive.identitySource ||
    sha(archive.identityRawText) !== archive.identityRawHash ||
    sha(archive.bridge) !== archive.bridgeHash ||
    sha(bundle) !== archive.bundleHash ||
    archive.bundleHash !== frozenBundles[name] ||
    sha(declaration) !== archive.declarationHash ||
    archive.sources.length !== archive.manifest.files.length
  )
    throw new Error('보관한 manifest·생성기·identity·bridge·bundle·declaration이 다릅니다.')
  const paths = new Set()
  for (const entry of archive.manifest.files) {
    const source = archive.sources.find((value) => value.path === entry.path)
    if (
      !source ||
      paths.has(entry.path) ||
      sha(source.text) !== entry.sha256 ||
      Buffer.byteLength(source.text) !== entry.bytes ||
      lf(source.rawText) !== source.text ||
      sha(source.rawText) !== source.rawHash ||
      Buffer.byteLength(source.rawText) !== source.rawBytes
    )
      throw new Error(`보존 원문이 다릅니다: ${entry.path}`)
    paths.add(entry.path)
  }
  return paths.size
}
async function check(profile) {
  const archive = JSON.parse(await readSource(resolve(directory, `${profile.name}.json`)))
  const bundle = await readSource(resolve(directory, `${profile.name}.mjs`))
  const declaration = await readSource(resolve(directory, `${profile.name}.d.mts`))
  if (
    archive.bridge !== (await bridgeFor(profile)) ||
    declaration !== (await declarationFor(profile))
  )
    throw new Error('명시한 최소 bridge·declaration이 다릅니다.')
  const count = verifyFormatPinArchive(profile.name, archive, bundle, declaration)
  return {
    name: profile.name,
    artifactHash: profile.artifactHash,
    files: count,
    bundleHash: archive.bundleHash,
  }
}
async function preserve(profile, captureFirst = false) {
  const independentDigestPending = frozenBundles[profile.name] === undefined
  if (independentDigestPending && (!captureFirst || profile.name !== 'supply-chain-6e7e61'))
    throw new Error('최초 6e7e61 캡처 뒤 독립 bundle SHA를 먼저 고정해야 합니다.')
  if (captureFirst) {
    if (!independentDigestPending)
      throw new Error('이미 독립 SHA를 고정한 핀은 최초 캡처하지 않습니다.')
    for (const extension of ['json', 'mjs', 'd.mts']) {
      try {
        await readFile(resolve(directory, `${profile.name}.${extension}`))
        throw new Error('기존 보관 파일이 있으면 최초 캡처하지 않습니다.')
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
  }
  const manifest = JSON.parse(await readSource(resolve(root, profile.manifest)))
  const { artifactHash, ...identity } = manifest
  if (artifactHash !== profile.artifactHash || sha(JSON.stringify(identity)) !== artifactHash)
    throw new Error(`현재 manifest가 보존 핀과 다릅니다: ${profile.name}`)
  const generatorRawText = await readFile(resolve(root, profile.generator), 'utf8')
  const generatorSource = lf(generatorRawText)
  if (sha(generatorSource) !== manifest.generatorHash)
    throw new Error('원본 생성기가 바뀌었습니다.')
  const identityRawText = await readFile(resolve(root, manifest.excludedGeneratedIdentity), 'utf8')
  const identitySource = lf(identityRawText)
  if (!identitySource.includes(`'${artifactHash}'`)) throw new Error('현재 identity가 다릅니다.')
  const sources = []
  for (const entry of manifest.files) {
    if (!entry.path.startsWith('src/') || entry.path.split('/').includes('..'))
      throw new Error('보존 경로가 범위를 벗어납니다.')
    const rawText = await readFile(resolve(root, entry.path), 'utf8'),
      text = lf(rawText)
    if (sha(text) !== entry.sha256 || Buffer.byteLength(text) !== entry.bytes)
      throw new Error(`현재 원문이 바뀌었습니다: ${entry.path}`)
    sources.push({
      path: entry.path,
      text,
      rawText,
      rawHash: sha(rawText),
      rawBytes: Buffer.byteLength(rawText),
    })
  }
  const bridge = await bridgeFor(profile),
    declaration = await declarationFor(profile)
  const parent = resolve(
    root,
    independentDigestPending
      ? 'output/supply-chain-6e7e61-preservation-20261013'
      : '.data/integration-engine-archive',
  )
  await mkdir(parent, { recursive: true })
  const staging = await mkdtemp(resolve(parent, `${profile.name}-`))
  for (const source of sources) await writeOnce(resolve(staging, source.path), source.rawText)
  await writeOnce(resolve(staging, manifest.excludedGeneratedIdentity), identityRawText)
  await writeOnce(resolve(staging, profile.generator), generatorRawText)
  await writeOnce(
    resolve(staging, profile.manifest),
    await readFile(resolve(root, profile.manifest), 'utf8'),
  )
  await writeOnce(resolve(staging, 'archive-entry.mjs'), bridge)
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
    banner: { js: `/** Generated immutable calculation archive: ${artifactHash}. */` },
  })
  for (const output of Object.values(result.metafile.outputs))
    if (output.imports.length) throw new Error('보관 실행 묶음에 외부 runtime import가 있습니다.')
  const allowed = new Set([
    'archive-entry.mjs',
    manifest.excludedGeneratedIdentity,
    ...manifest.files.map((entry) => entry.path),
  ])
  for (const input of Object.keys(result.metafile.inputs))
    if (!allowed.has(input.replaceAll('\\', '/')))
      throw new Error(`manifest 밖 runtime 원문입니다: ${input}`)
  const bundle = lf(result.outputFiles[0].text)
  const archive = {
    format: 'ai-cost-dashboard/calculation-format-pin-archive',
    version: 1,
    family: profile.family,
    artifactHash,
    manifest,
    generatorSource,
    generatorRawText,
    generatorRawHash: sha(generatorRawText),
    identitySource,
    identityRawText,
    identityRawHash: sha(identityRawText),
    bridge,
    bridgeHash: sha(bridge),
    declarationHash: sha(declaration),
    compiler: { name: 'esbuild', version: esbuild.version },
    bundleHash: sha(bundle),
    sources,
  }
  if (!independentDigestPending) verifyFormatPinArchive(profile.name, archive, bundle, declaration)
  const destination = independentDigestPending ? resolve(staging, 'captured-archive') : directory
  await writeOnce(resolve(destination, `${profile.name}.mjs`), bundle)
  await writeOnce(
    resolve(destination, `${profile.name}.json`),
    JSON.stringify(archive, null, 2) + '\n',
  )
  await writeOnce(resolve(destination, `${profile.name}.d.mts`), declaration)
  if (independentDigestPending)
    return {
      name: profile.name,
      artifactHash,
      files: sources.length,
      bundleHash: archive.bundleHash,
      independentDigestPending: true,
      stagingArchiveDirectory: relative(root, destination).replaceAll('\\', '/'),
    }
  return check(profile)
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const only = process.argv
    .find((argument) => argument.startsWith('--only='))
    ?.slice('--only='.length)
  const selected =
    only === undefined
      ? formatPinArchiveProfiles
      : formatPinArchiveProfiles.filter((profile) => profile.name === only)
  if (only !== undefined && selected.length !== 1)
    throw new Error('등록된 정확 보존 핀을 지정해야 합니다.')
  const captureFirst = process.argv.includes('--capture-first')
  if (
    captureFirst &&
    (!process.argv.includes('--write') ||
      selected.length !== 1 ||
      selected[0].name !== 'supply-chain-6e7e61')
  )
    throw new Error('최초 캡처는 --write --only=supply-chain-6e7e61에만 허용합니다.')
  const reports = []
  for (const profile of selected)
    reports.push(
      process.argv.includes('--write')
        ? await preserve(profile, captureFirst)
        : await check(profile),
    )
  process.stdout.write(JSON.stringify(reports, null, 2) + '\n')
}
