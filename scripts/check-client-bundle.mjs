import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join, relative, resolve } from 'node:path'
import ts from 'typescript'

// ai-cost-dashboard-benchmark-snapshot은 InferenceX 조회 도구의 식별 문자열이다. 조회 코드는 Node 전용이므로, 번들에 없어야 한다.
// ai-cost-dashboard-model-snapshot은 Epoch AI 조회 도구의 식별 문자열이고, Artificial Analysis의 키 이름과 API 주소는 내부 교차
// 확인 도구에만 있어야 한다.
const forbidden =
  /CLERK_SECRET_KEY|CLERK_WEBHOOK_SIGNING_SECRET|DATABASE_URL|BACKUP_[A-Z0-9_]*|ARTIFICIAL_ANALYSIS_API_KEY|artificialanalysis\.ai\/api|ai-cost-dashboard-benchmark-snapshot|ai-cost-dashboard-model-snapshot/g
const staticDir = resolve(process.env.NEXT_DIST_DIR ?? '.next', 'static')
const sourceDir = resolve(process.env.CHECK_CLIENT_SOURCE_DIR ?? 'src')
// 설치한 7.9.7 원문과 같은 constants 모듈의 단일 이름 참조만 예외로 둡니다.
// minifier의 process interop 차이는 허용하지만 앱 코드나 비밀 값에는 적용하지 않습니다.
function clerkConstants() {
  try {
    const root = new URL('../node_modules/@clerk/nextjs/', import.meta.url)
    const metadata = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
    if (metadata.name !== '@clerk/nextjs' || metadata.version !== '7.9.7') return null
    const pinned = [
      [
        'dist/esm/server/constants.js',
        'a1f4747933ca9c2f996ae6aa3b277cb5258d9e2d0550d1f63b18efe31c154d7d',
      ],
      [
        'dist/cjs/server/constants.js',
        '2e13ab2aa3408417c81a5730ed13932a4cc60df7be4cf943c8ee00e5d6b46755',
      ],
    ]
    let source = ''
    for (const [path, hash] of pinned) {
      const raw = readFileSync(new URL(path, root))
      if (createHash('sha256').update(raw).digest('hex') !== hash) return null
      if (!source) source = raw.toString('utf8')
    }
    return new Set([...source.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((match) => match[1]))
  } catch {
    return null
  }
}
const clerkEnvironmentNames = clerkConstants()

function sdkNameRange(text) {
  if (!clerkEnvironmentNames || [...text.matchAll(/CLERK_SECRET_KEY/g)].length !== 1) return null
  const source = ts.createSourceFile(
    'client.js',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  )
  if (source.parseDiagnostics.length) return null
  let allowed = null
  const visit = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isNumericLiteral(node.name) &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
      node.initializer.parameters.length === 3 &&
      ts.isBlock(node.initializer.body)
    ) {
      const factory = node.initializer
      let metadataCount = 0
      let valid = true
      const environment = []
      const names = []
      const read = (child) => {
        if (ts.isObjectLiteralExpression(child)) {
          const values = new Map(
            child.properties.flatMap((property) =>
              ts.isPropertyAssignment(property) &&
              (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
              ts.isStringLiteral(property.initializer)
                ? [[property.name.text, property.initializer.text]]
                : [],
            ),
          )
          if (values.get('name') === '@clerk/nextjs' && values.get('version') === '7.9.7')
            metadataCount++
        }
        if (
          ts.isPropertyAccessExpression(child) &&
          ts.isPropertyAccessExpression(child.expression) &&
          child.expression.name.text === 'env'
        ) {
          const owner = child.expression.expression
          const alias = ts.isIdentifier(owner)
            ? owner
            : ts.isPropertyAccessExpression(owner) &&
                owner.name.text === 'default' &&
                ts.isIdentifier(owner.expression)
              ? owner.expression
              : null
          if (!alias || !clerkEnvironmentNames.has(child.name.text)) valid = false
          environment.push(child.name.text)
          if (child.name.text === 'CLERK_SECRET_KEY')
            names.push({ node: child, alias: alias?.text })
        }
        ts.forEachChild(child, read)
      }
      read(factory.body)
      if (
        valid &&
        metadataCount === 1 &&
        names.length === 1 &&
        [
          'CLERK_API_VERSION',
          'CLERK_MACHINE_SECRET_KEY',
          'CLERK_ENCRYPTION_KEY',
          'NEXT_PUBLIC_CLERK_JS_URL',
          'NEXT_PUBLIC_CLERK_KEYLESS_DISABLED',
        ].every((name) => environment.includes(name))
      ) {
        const match = names[0]
        const imported = factory.body.statements.some(
          (statement) =>
            ts.isVariableStatement(statement) &&
            statement.declarationList.declarations.some(
              (declaration) =>
                ts.isIdentifier(declaration.name) &&
                declaration.name.text === match.alias &&
                declaration.initializer &&
                ts.isCallExpression(declaration.initializer) &&
                ts.isIdentifier(declaration.initializer.expression) &&
                ts.isIdentifier(factory.parameters[2].name) &&
                declaration.initializer.expression.text === factory.parameters[2].name.text &&
                declaration.initializer.arguments.length === 1 &&
                ts.isNumericLiteral(declaration.initializer.arguments[0]),
            ),
        )
        let expression = match.node
        while (
          ts.isBinaryExpression(expression.parent) &&
          expression.parent.operatorToken.kind === ts.SyntaxKind.CommaToken
        )
          expression = expression.parent
        // SDK가 남긴 사용하지 않는 이름 읽기만 허용합니다. 할당·반환·호출 인수는 예외가 아닙니다.
        if (imported && ts.isExpressionStatement(expression.parent))
          allowed = [match.node.getStart(source), match.node.end]
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return allowed
}

function localStorageKeyRanges(text) {
  if (!/BACKUP_[A-Z0-9_]*/.test(text)) return []
  const source = ts.createSourceFile(
    'client.tsx',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  if (source.parseDiagnostics.length) return []
  const keys = new Map()
  for (const statement of source.statements) {
    if (
      !ts.isVariableStatement(statement) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const)
    )
      continue
    for (const declaration of statement.declarationList.declarations) {
      if (
        ts.isIdentifier(declaration.name) &&
        /^BACKUP_[A-Z0-9_]+$/.test(declaration.name.text) &&
        declaration.initializer &&
        ts.isStringLiteral(declaration.initializer) &&
        declaration.initializer.text.startsWith('ai-cost-dashboard:') &&
        !declaration.initializer.text.match(forbidden)
      )
        keys.set(declaration.name.text, declaration)
    }
  }
  const references = []
  const visit = (node) => {
    if (ts.isIdentifier(node) && keys.has(node.text)) {
      const parent = node.parent
      if (
        (ts.isVariableDeclaration(parent) ||
          ts.isParameter(parent) ||
          ts.isBindingElement(parent) ||
          ts.isImportSpecifier(parent) ||
          ts.isImportClause(parent) ||
          ts.isNamespaceImport(parent) ||
          ts.isFunctionDeclaration(parent) ||
          ts.isClassDeclaration(parent)) &&
        parent.name === node &&
        parent !== keys.get(node.text)
      )
        keys.delete(node.text)
      references.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return references
    .filter((node) => {
      if (!keys.has(node.text)) return false
      const parent = node.parent
      // 로컬 const의 선언·읽기만 제외합니다. env/property/import/string의 같은 이름은 계속 검사합니다.
      return !(
        ('name' in parent && parent.name === node && parent !== keys.get(node.text)) ||
        ('propertyName' in parent && parent.propertyName === node)
      )
    })
    .map((node) => [node.getStart(source), node.end])
}

export function clientBundleViolationNames(text, values = [], clientSource = false) {
  const range = clientSource ? null : sdkNameRange(text)
  const ranges = clientSource ? localStorageKeyRanges(text) : range ? [range] : []
  const checked = ranges
    .sort((a, b) => b[0] - a[0])
    .reduce((value, [start, end]) => value.slice(0, start) + value.slice(end), text)
  const names = [...new Set(checked.match(forbidden) ?? [])]
  if (
    values.some((value) => typeof value === 'string' && value.length >= 16 && text.includes(value))
  )
    names.push('서버 비밀 값')
  return names
}
const secretValues = [
  process.env.CLERK_SECRET_KEY,
  process.env.CLERK_WEBHOOK_SIGNING_SECRET,
  process.env.DATABASE_URL,
  process.env.BACKUP_DATABASE_URL,
  process.env.BACKUP_PASSPHRASE,
].filter((value) => typeof value === 'string' && value.length >= 16)

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })
}

function main() {
  try {
    if (!existsSync(staticDir)) throw new Error('클라이언트 번들 디렉터리가 없다.')
    const violations = []
    for (const path of files(staticDir)) {
      const text = readFileSync(path, 'utf8')
      const names = clientBundleViolationNames(text, secretValues)
      if (names.length > 0) violations.push(`${relative(process.cwd(), path)}: ${names.join(', ')}`)
    }
    if (existsSync(sourceDir)) {
      for (const path of files(sourceDir).filter((path) => /\.[cm]?[jt]sx?$/.test(path))) {
        const text = readFileSync(path, 'utf8')
        if (!/^\s*['"]use client['"]/.test(text)) continue
        const names = clientBundleViolationNames(text, secretValues, true)
        if (names.length > 0)
          violations.push(`${relative(process.cwd(), path)}: ${names.join(', ')}`)
      }
    }
    if (violations.length > 0) {
      throw new Error(
        `클라이언트 코드에 서버 비밀 값 또는 허용하지 않은 변수 이름이 있다.\n${violations.join('\n')}`,
      )
    }
    console.log('클라이언트 코드에 서버 비밀 값과 허용하지 않은 변수 이름이 없다.')
  } catch (error) {
    console.error(error instanceof Error ? error.message : '클라이언트 번들을 확인하지 못했다.')
    process.exitCode = 1
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
