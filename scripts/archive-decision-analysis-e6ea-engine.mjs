import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
const frozenBundleHash = 'c742c98b402f641343bd61cda9e4ba04444a29a6451fc78df1bb946be4e095c0'
const frozenHash = 'e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83'
const frozenIdentityHash = 'b2c39235baae4c0969b17954de0a65dfd52c0c404930ee6ab4750c30c11dedc1'
const archiveDirectory = resolve(root, 'src/infrastructure/enterprise/archives')
const metadataPath = resolve(archiveDirectory, 'decision-analysis-e6ea.json')
const bundlePath = resolve(archiveDirectory, 'decision-analysis-e6ea.mjs')
const lf = (text) => text.replace(/\r\n?/g, '\n')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const readSource = async (path) => lf(await readFile(path, 'utf8'))
const bridge = `import { projectDecisionModelCandidateCosts } from './src/application/enterprise/project-decision-model-candidate-costs.ts'
import { operatingToJson } from './src/application/enterprise/dtos/operating-records.ts'
import { createDecisionCostGraphs } from './src/application/enterprise/decision-cost-graphs.ts'
import { DecisionDemandScenarioEvaluator, evaluateDecisionSensitivity } from './src/application/enterprise/use-cases/evaluate-decision-sensitivity.ts'
import { Money } from './src/domain/value-objects/money.ts'
import { Decimal } from './src/domain/value-objects/decimal.ts'
export const createArchivedDecisionCostGraphs = createDecisionCostGraphs
const money = value => Money.of(Decimal.parse(value.amount.toString()), value.currency)
const cost = value => value.status === 'calculated' ? { ...value, value: money(value.value) } : value.status === 'unknown' && value.knownPartial !== undefined ? { ...value, knownPartial: money(value.knownPartial) } : value
// 계약에서 Money인 필드만 보관 엔진의 클래스로 복원합니다.
const modelCopy = model => ({ ...model, segments: model.segments.map(segment => ({ ...segment, alternatives: segment.alternatives.map(alternative => ({
  ...alternative,
  operating: alternative.operating === null ? null : { ...alternative.operating,
    inputPricePerMillion: money(alternative.operating.inputPricePerMillion),
    outputPricePerMillion: money(alternative.operating.outputPricePerMillion),
    humanPricePerMinute: money(alternative.operating.humanPricePerMinute),
    additionalCost: money(alternative.operating.additionalCost),
  },
  fixedCash: alternative.fixedCash === null ? null : { ...alternative.fixedCash, flows: alternative.fixedCash.flows.map(flow => ({ ...flow, amount: money(flow.amount) })) },
  capacity: typeof alternative.capacity === 'string' ? alternative.capacity : { ...alternative.capacity, pool: { ...alternative.capacity.pool, costLines: alternative.capacity.pool.costLines.map(line => ({ ...line, cost: cost(line.cost) })) } },
})) })) })
export async function projectArchivedDecisionModelCandidateCosts(fixed, selection, hasher) {
  return operatingToJson(await projectDecisionModelCandidateCosts({ ...fixed, model: modelCopy(fixed.model) }, selection, hasher))
}
export class ArchivedDecisionDemandScenarioEvaluator extends DecisionDemandScenarioEvaluator {
  constructor(model, hasher) { super(modelCopy(model), hasher) }
}
export async function evaluateArchivedDecisionSensitivity(policy, evaluator, options, hasher) {
  if (!(evaluator instanceof ArchivedDecisionDemandScenarioEvaluator)) throw new Error('보관 엔진의 실행기가 필요합니다.')
  return evaluateDecisionSensitivity(policy, evaluator, options, hasher)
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
    await readSource(
      resolve(root, 'src/application/enterprise/decision-analysis-engine-artifact.json'),
    ),
  )
  if (manifest.artifactHash !== frozenHash)
    throw new Error('e6ea analysis 원본만 보관할 수 있습니다.')
  const generatorSource = await readSource(resolve(root, 'scripts/decision-analysis-artifact.mjs'))
  if (sha(generatorSource) !== manifest.generatorHash) throw new Error('원본 생성기 해시 불일치')
  const stagingParent = resolve(root, '.data/integration-engine-archive')
  await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(resolve(stagingParent, 'decision-analysis-e6ea-'))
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
    banner: { js: `/** Generated immutable decision analysis archive: ${frozenHash}. */` },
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
        format: 'ai-cost-dashboard/decision-analysis-engine-archive',
        version: 1,
        engineVersion: 'decision-analysis/1',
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

export function verifyDecisionAnalysisArchive(archive, bundle) {
  const { artifactHash, ...identity } = archive.manifest
  if (
    archive.format !== 'ai-cost-dashboard/decision-analysis-engine-archive' ||
    archive.version !== 1 ||
    archive.engineVersion !== 'decision-analysis/1' ||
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
  const count = verifyDecisionAnalysisArchive(archive, await readSource(bundlePath))
  process.stdout.write(
    `Decision analysis archive ${frozenHash}: ${count} source files, bundle ${archive.bundleHash}\n`,
  )
}
