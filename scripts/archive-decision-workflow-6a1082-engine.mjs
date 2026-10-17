import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const frozenHash = '6a10824356da286de8c2510b692ae36fc8f939e65b8ac4c8be55a35e1e8fdf87'
const frozenBundleHash = 'de38147b0bf2e6abc711a02b38860f20c6170a302f4b45d1c914be5f61f3c4aa'
const base = 'src/infrastructure/enterprise/archives/decision-workflow-6a1082'
const lf = (text) => text.replace(/\r\n?/g, '\n')
const read = async (path) => lf(await readFile(resolve(root, path), 'utf8'))
const sha = (text) => createHash('sha256').update(text).digest('hex')
if (process.argv.includes('--write')) {
  try {
    await read(`${base}.json`)
    throw new Error('기존 보관본은 덮어쓰지 않습니다.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const identity = JSON.parse(
    await read('src/application/enterprise/decision-workflow-engine-artifact.json'),
  )
  if (identity.artifactHash !== frozenHash) throw new Error('6a1082 원본만 보관할 수 있습니다.')
  for (const file of identity.files) {
    const source = await read(file.path)
    if (sha(source) !== file.sha256 || Buffer.byteLength(source) !== file.bytes)
      throw new Error(`고정 원문 불일치: ${file.path}`)
  }
  const require = createRequire(import.meta.url)
  const esbuild = require(createRequire(require.resolve('vite/package.json')).resolve('esbuild'))
  const bridge = `import { evaluateFixedDecisionWorkflow } from './src/application/enterprise/use-cases/evaluate-decision-workflow.ts'
import { Money } from './src/domain/value-objects/money.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
const money=value=>Money.of(Decimal.parse(value.amount.toString()),value.currency)
const cost=value=>value.status==='calculated'?{...value,value:money(value.value)}:value.status==='unknown'&&value.knownPartial!==undefined?{...value,knownPartial:money(value.knownPartial)}:value
export const evaluateArchivedDecisionWorkflow=(input,hasher)=>evaluateFixedDecisionWorkflow({...input,alternatives:input.alternatives.map(alternative=>({...alternative,components:alternative.components.map(component=>({...component,costLines:component.costLines.map(line=>({...line,cost:cost(line.cost)}))}))}))},hasher)
`
  const result = await esbuild.build({
    absWorkingDir: root,
    stdin: {
      contents: bridge,
      resolveDir: root,
      sourcefile: 'archive-decision-workflow-6a1082-entry.mjs',
    },
    alias: { '@': resolve(root, 'src') },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    metafile: true,
    banner: { js: `/** Immutable decision workflow archive: ${frozenHash}. */` },
  })
  if (Object.values(result.metafile.outputs).some((output) => output.imports.length))
    throw new Error('외부 runtime import를 포함할 수 없습니다.')
  const bundle = lf(result.outputFiles[0].text)
  if (sha(bundle) !== frozenBundleHash) throw new Error('독립 고정 bundle hash가 다릅니다.')
  await writeFile(resolve(root, `${base}.mjs`), bundle)
  await writeFile(
    resolve(root, `${base}.json`),
    JSON.stringify(
      {
        format: 'ai-cost-dashboard/decision-workflow-engine-archive',
        version: 1,
        engineArtifactHash: frozenHash,
        bundleHash: sha(bundle),
        identity,
      },
      null,
      2,
    ) + '\n',
  )
  await writeFile(
    resolve(root, `${base}.d.mts`),
    "import type { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'\nexport const evaluateArchivedDecisionWorkflow: typeof evaluateFixedDecisionWorkflow\n",
  )
}
const metadata = JSON.parse(await read(`${base}.json`))
if (
  metadata.bundleHash !== frozenBundleHash ||
  metadata.engineArtifactHash !== frozenHash ||
  sha(await read(`${base}.mjs`)) !== metadata.bundleHash
)
  throw new Error('보관본 무결성 불일치')
process.stdout.write(`Decision workflow archive ${frozenHash}: ${metadata.bundleHash}\n`)
