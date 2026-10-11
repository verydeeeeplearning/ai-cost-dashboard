import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, relative } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const directory = resolve(root, 'src/infrastructure/enterprise/archives')
const metadataPath = resolve(directory, 'enterprise-portfolio-v1.json')
const bundlePath = resolve(directory, 'enterprise-portfolio-v1.mjs')
const frozenArchiveHash = 'f8a82b510f4a07765cd1067c56a87cce51b9346f92ce5faad81e4d40f16f7b72'
const frozenBundleHash = '3df82bd7928847b58dd9be930fd31a61143d8620990376c0c0e3bf06a1cbbee3'
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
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

if (process.argv.includes('--write')) {
  try {
    await readFile(metadataPath)
    throw new Error('기존 portfolio archive를 덮어쓰지 않습니다.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const source = lf(
    await readFile(resolve(root, 'src/domain/enterprise/portfolio-evaluation.ts'), 'utf8'),
  )
  if (!source.includes("ENTERPRISE_PORTFOLIO_ENGINE_VERSION = 'enterprise-portfolio-1.0.0'"))
    throw new Error('원래 v1 runtime만 보관할 수 있습니다.')
  const require = createRequire(import.meta.url)
  const esbuild = require(createRequire(require.resolve('vite/package.json')).resolve('esbuild'))
  const built = await esbuild.build({
    absWorkingDir: root,
    stdin: { contents: bridge, resolveDir: root, sourcefile: 'archive-portfolio-entry.mjs' },
    alias: { '@': resolve(root, 'src') },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    metafile: true,
    banner: { js: '/** Immutable enterprise-portfolio-1.0.0 replay engine. */' },
  })
  if (Object.values(built.metafile.outputs).some((output) => output.imports.length))
    throw new Error('보관 실행 묶음에 외부 import가 남아 있습니다.')
  const paths = [
    ...new Set([
      ...Object.keys(built.metafile.inputs)
        .filter((path) => path !== 'archive-portfolio-entry.mjs')
        .map((path) => relative(root, resolve(root, path)).replaceAll('\\', '/')),
      'src/application/enterprise/dtos/portfolio-evaluation.ts',
      'src/application/enterprise/dtos/decision-evaluation.ts',
      'src/application/enterprise/dtos/context.ts',
      'src/application/ports/hasher.ts',
    ]),
  ].sort()
  if (paths.some((path) => !path.startsWith('src/') || path.includes('..')))
    throw new Error('보관 원문 경로가 범위를 벗어났습니다.')
  const sources = await Promise.all(
    paths.map(async (path) => {
      const text = lf(await readFile(resolve(root, path), 'utf8'))
      return { path, sha256: sha(text), bytes: Buffer.byteLength(text), text }
    }),
  )
  const manifest = {
    format: 'ai-cost-dashboard/portfolio-engine-archive',
    version: 1,
    engineVersion: 'enterprise-portfolio-1.0.0',
    documentVersion: 1,
    compiler: { name: 'esbuild', version: esbuild.version },
    bridgeHash: sha(bridge),
    files: sources.map(({ path, sha256, bytes }) => ({ path, sha256, bytes })),
  }
  const bundle = lf(built.outputFiles[0].text)
  const metadata =
    JSON.stringify(
      {
        ...manifest,
        artifactHash: sha(JSON.stringify(manifest)),
        bundleHash: sha(bundle),
        bridge,
        sources,
      },
      null,
      2,
    ) + '\n'
  await mkdir(directory, { recursive: true })
  await writeFile(bundlePath, bundle)
  await writeFile(metadataPath, metadata)
  await writeFile(
    resolve(directory, 'enterprise-portfolio-v1.d.mts'),
    `import type { Hasher } from '@/application/ports/hasher'\nimport type { EvaluatePortfolioInput, PortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'\nexport function evaluateArchivedPortfolioReview(input: EvaluatePortfolioInput, hasher: Hasher): Promise<PortfolioEvaluationDocument>\n`,
  )
  process.stdout.write(
    JSON.stringify(
      {
        archiveHash: sha(metadata),
        bundleHash: sha(bundle),
        artifactHash: sha(JSON.stringify(manifest)),
        files: paths,
      },
      null,
      2,
    ) + '\n',
  )
} else {
  const text = lf(await readFile(metadataPath, 'utf8'))
  const archive = JSON.parse(text)
  const bundle = lf(await readFile(bundlePath, 'utf8'))
  if (!frozenArchiveHash || sha(text) !== frozenArchiveHash || sha(bundle) !== frozenBundleHash)
    throw new Error('보관된 원문·manifest·실행 묶음이 변조되었습니다.')
  for (const entry of archive.sources)
    if (sha(entry.text) !== entry.sha256 || Buffer.byteLength(entry.text) !== entry.bytes)
      throw new Error(`보관 원문 hash가 다릅니다: ${entry.path}`)
  process.stdout.write(`portfolio v1 archive verified: ${archive.sources.length} sources\n`)
}
