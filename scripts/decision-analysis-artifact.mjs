import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, relative, dirname } from 'node:path'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const entries = [
  'src/application/enterprise/decision-cost-graphs.ts',
  'src/application/enterprise/use-cases/evaluate-decision-sensitivity.ts',
  'src/application/enterprise/project-decision-model-candidate-costs.ts',
]
const identityPath = 'src/application/enterprise/decision-analysis-engine-artifact.ts'
const manifestPath = 'src/application/enterprise/decision-analysis-engine-artifact.json'
const source = (path) =>
  readFile(resolve(root, path), 'utf8').then((s) => s.replace(/\r\n?/g, '\n'))
const hash = (text) => createHash('sha256').update(text).digest('hex')
const files = new Map()
async function resolveImport(specifier, parent) {
  if (!specifier.startsWith('@/') && !specifier.startsWith('.'))
    throw new Error(
      `Decision analysis engine has an unpinned external runtime dependency: ${specifier}`,
    )
  const path = specifier.startsWith('@/')
    ? `src/${specifier.slice(2)}`
    : relative(root, resolve(root, dirname(parent), specifier)).replaceAll('\\', '/')
  if (path.startsWith('../')) throw new Error('TC artifact source must stay inside the repository')
  for (const candidate of [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`]) {
    try {
      await readFile(resolve(root, candidate))
      return candidate
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error
    }
  }
  throw new Error(`Missing TC artifact dependency: ${path}`)
}
async function visit(path) {
  // 식별자 파일은 자기 hash를 포함하므로 원본 묶음에서 제외합니다.
  if (path === identityPath || files.has(path)) return
  const text = await source(path)
  files.set(path, { path, sha256: hash(text), bytes: Buffer.byteLength(text) })
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const rejectDynamicDependencies = (node) => {
    if (
      ts.isImportEqualsDeclaration(node) ||
      (ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) && node.expression.text === 'require')))
    )
      throw new Error(
        `Dynamic runtime dependencies are not allowed in the Decision analysis source artifact: ${path}`,
      )
    ts.forEachChild(node, rejectDynamicDependencies)
  }
  rejectDynamicDependencies(ast)
  for (const statement of ast.statements) {
    let specifier
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause
      if (clause?.isTypeOnly) continue
      if (
        !clause?.name &&
        clause?.namedBindings &&
        ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.every((element) => element.isTypeOnly)
      )
        continue
      specifier = statement.moduleSpecifier
    } else if (ts.isExportDeclaration(statement)) {
      if (
        statement.isTypeOnly ||
        (statement.exportClause &&
          ts.isNamedExports(statement.exportClause) &&
          statement.exportClause.elements.every((element) => element.isTypeOnly))
      )
        continue
      specifier = statement.moduleSpecifier
    }
    if (specifier && ts.isStringLiteral(specifier))
      await visit(await resolveImport(specifier.text, path))
  }
}
for (const entry of entries) await visit(entry)
const identity = {
  format: 'ai-cost-dashboard/decision-analysis-source-artifact',
  version: 1,
  algorithm: 'sha256-canonical-source-manifest-lf',
  entries,
  generatorHash: hash(await source('scripts/decision-analysis-artifact.mjs')),
  excludedGeneratedIdentity: identityPath,
  files: [...files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
}
const artifactHash = hash(JSON.stringify(identity))
const manifestText = JSON.stringify({ ...identity, artifactHash }, null, 2) + '\n'
const constantText = `/** scripts/decision-analysis-artifact.mjs가 생성합니다. 원본 줄바꿈은 LF로 고정합니다. */\nexport const DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH =\n  '${artifactHash}'\n`
if (process.argv.includes('--write')) {
  await writeFile(resolve(root, manifestPath), manifestText)
  await writeFile(resolve(root, identityPath), constantText)
} else if (
  (await source(manifestPath)) !== manifestText ||
  (await source(identityPath)) !== constantText
) {
  throw new Error(
    'Decision analysis engine source artifact changed; regenerate and review its identity',
  )
}
process.stdout.write(
  `Decision analysis source artifact ${artifactHash}: ${files.size} pinned files\n`,
)
