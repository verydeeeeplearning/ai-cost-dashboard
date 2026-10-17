import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const read = async (path) => lf(await readFile(resolve(root, path), 'utf8'))
const publicDir = 'src/infrastructure/enterprise/archives'
const profiles = [
  [
    'src/application/tca/engine-artifact.json',
    'src/infrastructure/tca/archives/tca-449971',
    'src/infrastructure/tca/archives/tca-63f660',
    '449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447',
  ],
  [
    'src/application/enterprise/decision-analysis-engine-artifact.json',
    `${publicDir}/decision-analysis-042230`,
    `${publicDir}/decision-analysis-b7b562`,
    '042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000',
  ],
  [
    'src/application/enterprise/decision-multi-axis-engine-artifact.json',
    `${publicDir}/decision-multi-axis-184699`,
    `${publicDir}/decision-multi-axis-a64160`,
    '184699cbe3c656042c3f07195c34a63c0da9575cfbe784a8b3dd0de3e1302ad5',
  ],
  [
    'src/application/enterprise/portfolio-engine-artifact.json',
    `${publicDir}/enterprise-portfolio-eb4e4c`,
    `${publicDir}/enterprise-portfolio-bc4e16`,
    'eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2',
  ],
  [
    'src/application/enterprise/supply-chain-engine-artifact.json',
    `${publicDir}/supply-chain-e77b60`,
    `${publicDir}/supply-chain-6e7e61`,
    'e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79',
  ],
]
const frozenBundles = {
  '449971f17ad5ec5757bea2ec0a7404999e00e5f1436cc4a696f0e832bdc27447':
    '68da07bd40cbd41e6cc7eae3c8d4fb0eb8e8feadc3b83ee83b072f9f946e1cb6',
  '042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000':
    '8fcb26d1b763b1f7d911f8e880292c1fb81e5ee1e86442d1c85a9ab1aa937110',
  '184699cbe3c656042c3f07195c34a63c0da9575cfbe784a8b3dd0de3e1302ad5':
    'd0d8413d736f1448cfb64716d05aa685a7d31bf1d0bb95cef8a35a04b54c2031',
  eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2:
    '4230b6ad521e1885f785637be15ee6cb88598cdbd7edeac66f2f54a67b0ca859',
  e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79:
    'd17856a8d6c203421a1b4ddab551caa9b73ff0a726ab8bb49161bbe28adca617',
}
const preimages = JSON.parse(
  await read(
    'docs/operations/customer-presentation-scenarios/implementation-20261016/before-response-time/manifest.json',
  ),
).files
const preimage = new Map(preimages.map((file) => [file.path, file.backup]))
const once = async (path, text) => {
  try {
    if ((await read(path)) !== text) throw new Error(`보관본을 덮어쓸 수 없습니다: ${path}`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await mkdir(dirname(resolve(root, path)), { recursive: true })
    await writeFile(resolve(root, path), text, { flag: 'wx' })
  }
}
for (const [manifestPath, base, template, frozenHash] of profiles) {
  if (process.argv.includes('--write')) {
    const manifest = JSON.parse(await read(preimage.get(manifestPath) ?? manifestPath))
    if (manifest.artifactHash !== frozenHash) throw new Error('명시한 이전 버전만 보존합니다.')
    const directory = await mkdtemp(
      resolve(root, '.data/integration-engine-archive/response-time-'),
    )
    const sources = []
    for (const file of manifest.files) {
      if (!file.path.startsWith('src/') || file.path.includes('..'))
        throw new Error('고정 원문 경로 오류')
      const text = await read(preimage.get(file.path) ?? file.path)
      if (sha(text) !== file.sha256 || Buffer.byteLength(text) !== file.bytes)
        throw new Error(`원문 불일치: ${file.path}`)
      sources.push({ ...file, text })
      await mkdir(dirname(resolve(directory, file.path)), { recursive: true })
      await writeFile(resolve(directory, file.path), text)
    }
    const identitySource = await read(
      preimage.get(manifest.excludedGeneratedIdentity) ?? manifest.excludedGeneratedIdentity,
    )
    if (!identitySource.includes(`'${frozenHash}'`)) throw new Error('이전 identity 불일치')
    await mkdir(dirname(resolve(directory, manifest.excludedGeneratedIdentity)), {
      recursive: true,
    })
    await writeFile(resolve(directory, manifest.excludedGeneratedIdentity), identitySource)
    const bridge = JSON.parse(await read(`${template}.json`)).bridge
    const declaration = await read(`${template}.d.mts`)
    await writeFile(resolve(directory, 'archive-entry.mjs'), bridge)
    const require = createRequire(import.meta.url)
    const esbuild = require(createRequire(require.resolve('vite/package.json')).resolve('esbuild'))
    const result = await esbuild.build({
      absWorkingDir: directory,
      entryPoints: ['archive-entry.mjs'],
      alias: { '@': resolve(directory, 'src') },
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2022',
      charset: 'utf8',
      legalComments: 'none',
      write: false,
      metafile: true,
      banner: { js: `/** Immutable response-time predecessor: ${frozenHash}. */` },
    })
    if (Object.values(result.metafile.outputs).some((output) => output.imports.length))
      throw new Error('외부 runtime import를 포함할 수 없습니다.')
    const bundle = lf(result.outputFiles[0].text)
    if (sha(bundle) !== frozenBundles[frozenHash])
      throw new Error('독립 고정 bundle hash가 다릅니다.')
    await once(`${base}.mjs`, bundle)
    await once(`${base}.d.mts`, declaration)
    await once(
      `${base}.json`,
      JSON.stringify(
        {
          format: 'ai-cost-dashboard/response-time-engine-predecessor',
          version: 1,
          artifactHash: frozenHash,
          manifest,
          identitySource,
          bridge,
          bundleHash: sha(bundle),
          declarationHash: sha(declaration),
          sources,
        },
        null,
        2,
      ) + '\n',
    )
  }
  const archive = JSON.parse(await read(`${base}.json`))
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.artifactHash !== frozenHash ||
    archive.bundleHash !== frozenBundles[frozenHash] ||
    artifactHash !== frozenHash ||
    sha(JSON.stringify(identity)) !== frozenHash ||
    sha(await read(`${base}.mjs`)) !== archive.bundleHash ||
    sha(await read(`${base}.d.mts`)) !== archive.declarationHash ||
    archive.sources.length !== archive.manifest.files.length
  )
    throw new Error(`보관본 무결성 오류: ${base}`)
  for (const file of archive.sources) {
    if (sha(file.text) !== file.sha256 || Buffer.byteLength(file.text) !== file.bytes)
      throw new Error('보존 원문 불일치')
  }
  process.stdout.write(`${base}: ${frozenHash} / ${archive.bundleHash}\n`)
}
