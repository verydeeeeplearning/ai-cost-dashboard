async function main() {
  // 이 실행 원문은 CommonJS(.cjs)이며 원본 V8 자료 수집에는 Node require를 사용한다.
  /* eslint-disable @typescript-eslint/no-require-imports */
  // 신규 시험의 native coverage와 통합 원문을 읽기 전용으로 대사한다.
  const fs = require('node:fs')
  const path = require('node:path')
  const crypto = require('node:crypto')
  const { createRequire } = require('node:module')
  const root = process.cwd()
  const integration = 'C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration'
  const report = path.join(root, 'docs/operations/enterprise-ai-economics/observations-coverage')
  const native = path.join(root, '.data/observations-coverage/coverage')
  const normalizeSource = (s) =>
    s
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trimEnd()
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex')
  const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''))
  const write = (p, v) => fs.writeFileSync(path.join(report, p), JSON.stringify(v, null, 2) + '\n')
  fs.mkdirSync(report, { recursive: true })
  const base = json(
    path.join(
      integration,
      'docs/operations/enterprise-ai-economics/full-regression/coverage-baseline.json',
    ),
  )
  const rawBaseline = fs.readFileSync(path.join(integration, 'coverage/coverage-summary.json'))
  if (sha(rawBaseline) !== base.rawCoverageSummarySha256) throw new Error('통합 summary SHA 불일치')
  const baselineSummary = JSON.parse(rawBaseline)
  const summary = json(path.join(native, 'coverage-summary.json'))
  const final = json(path.join(native, 'coverage-final.json'))
  const vitestRequire = createRequire(require.resolve('@vitest/coverage-v8/package.json'))
  const libCoverage = vitestRequire('@vitest/istanbul-lib-coverage')
  const libReport = vitestRequire('@vitest/istanbul-lib-report')
  const htmlDir = path.join(native, 'html')
  const htmlReport = await libReport.createAsync('html', { projectRoot: root })
  htmlReport.execute(
    libReport.createContext({
      dir: htmlDir,
      coverageMap: libCoverage.createCoverageMap(final),
    }),
  )
  function annotations(h) {
    const pre = h.split('<pre class="prettyprint lang-js">')[1]?.split('</pre>')[0]
    if (!pre) throw new Error('HTML source 없음')
    const stack = [],
      rows = []
    let line = 1,
      column = 0,
      source = ''
    const loc = () => ({ line, column })
    const decode = (text) =>
      text.replace(
        /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
        (_, v) =>
          ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[v] ??
          String.fromCodePoint(v[1] === 'x' ? parseInt(v.slice(2), 16) : parseInt(v.slice(1), 10)),
      )
    for (const token of pre.match(/<[^>]*>|[^<]+/g) ?? []) {
      if (token.startsWith('<span')) {
        stack.push({
          start: loc(),
          suppress: token.includes('missing-if-branch'),
          kind: token.includes('cbranch-no')
            ? 'branch'
            : token.includes('missing-if-branch')
              ? 'if'
              : null,
          text: '',
        })
      } else if (token === '</span>') {
        const s = stack.pop()
        if (s?.kind)
          rows.push({
            kind: s.kind,
            side: s.suppress ? s.text.trim() : null,
            start: s.start,
            end: loc(),
          })
      } else if (!token.startsWith('<')) {
        const text = decode(token)
        for (const s of stack) s.text += text
        if (stack.some((s) => s.suppress)) continue
        source += text
        for (const c of text) {
          if (c === '\n') {
            line++
            column = 0
          } else column++
        }
      }
    }
    return { rows, source }
  }
  const relative = (p) => p.replaceAll('\\', '/').split('/src/').pop()
  const baselineKeys = new Map(
    Object.keys(baselineSummary)
      .filter((k) => k !== 'total')
      .map((k) => ['src/' + relative(k), k]),
  )
  const ownKeys = new Map(
    Object.keys(summary)
      .filter((k) => k !== 'total')
      .map((k) => ['src/' + relative(k), k]),
  )
  const nativeKeys = new Map(Object.keys(final).map((k) => ['src/' + relative(k), k]))
  const selected = [
    'src/application/enterprise/use-cases/observations.ts',
    'src/application/enterprise/use-cases/evaluate-economic-value.ts',
    'src/infrastructure/db/enterprise-observation-unit-of-work.ts',
    'src/infrastructure/db/repositories/enterprise-observation-repository.ts',
    'src/infrastructure/db/repositories/enterprise-measurement-repository.ts',
    'src/domain/enterprise/measurement.ts',
    'src/domain/enterprise/measurement-record.ts',
    'src/domain/enterprise/measurement-dataset.ts',
    'src/domain/enterprise/revenue-dataset.ts',
    'src/domain/enterprise/service-commercial-plan.ts',
    'src/infrastructure/enterprise/measurement-parser.ts',
    'src/infrastructure/http/routes/enterprise-observations-api.ts',
  ]
  const nativeSelected = {},
    perFile = []
  for (const file of selected) {
    const original = fs.readFileSync(path.join(integration, 'coverage', file + '.html'), 'utf8')
    const current = fs.readFileSync(path.join(htmlDir, file + '.html'), 'utf8')
    const before = annotations(original),
      after = annotations(current)
    if (normalizeSource(before.source) !== normalizeSource(after.source))
      throw new Error('제품 source 또는 HTML 원문 불일치: ' + file)
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    if (normalizeSource(before.source) !== normalizeSource(source))
      throw new Error('기준선 HTML과 현재 제품 source 불일치: ' + file)
    const key = (r) => JSON.stringify(r)
    const afterSet = new Set(after.rows.map(key))
    const nativeFile = final[nativeKeys.get(file)]
    const proofs = before.rows.map((marker) => {
      const candidates = []
      for (const [branchId, branch] of Object.entries(nativeFile.branchMap)) {
        const pointMatches = (point) =>
          point.line === marker.start.line && point.column === marker.start.column
        if (marker.kind === 'if') {
          if (branch.type !== 'if' || !pointMatches(branch.loc.start)) continue
          const slot = marker.side === 'I' ? 0 : 1
          candidates.push({
            branchId,
            slot,
            type: branch.type,
            location: branch.locations[slot],
            hitCount: nativeFile.b[branchId][slot],
          })
        } else {
          for (const [slot, location] of branch.locations.entries())
            if (pointMatches(location.start))
              candidates.push({
                branchId,
                slot,
                type: branch.type,
                location,
                hitCount: nativeFile.b[branchId][slot],
              })
        }
      }
      return {
        ...marker,
        nativeMatches: candidates,
        provenCovered: candidates.length === 1 && candidates[0].hitCount > 0,
      }
    })
    const closed = proofs.filter((p) => p.provenCovered)
    const provenSlots = [
      ...new Set(closed.flatMap((p) => p.nativeMatches.map((c) => c.branchId + ':' + c.slot))),
    ]
    nativeSelected[file] = { path: file, branchMap: nativeFile.branchMap, b: nativeFile.b }
    perFile.push({
      file,
      sourceSha256: sha(fs.readFileSync(path.join(root, file))),
      baselineHtmlSha256: sha(original),
      ownHtmlSha256: sha(current),
      baseline: baselineSummary[baselineKeys.get(file)].branches,
      owning: summary[ownKeys.get(file)].branches,
      minimumAdditionalCovered:
        baselineSummary[baselineKeys.get(file)].branches.total ===
        summary[ownKeys.get(file)].branches.total
          ? Math.max(
              0,
              summary[ownKeys.get(file)].branches.covered -
                baselineSummary[baselineKeys.get(file)].branches.covered,
            )
          : null,
      baselineUncoveredHtmlAnnotations: before.rows.length,
      resolvedHtmlAnnotations: closed.length,
      provenNewCoveredBranchSlots: provenSlots.length,
      provenSlotIds: provenSlots,
      htmlAnnotationsAbsent: before.rows.filter((r) => !afterSet.has(key(r))).length,
      resolved: closed,
      stillMissing: proofs.filter((p) => !p.provenCovered),
    })
  }
  const status = json(
    'C:/Users/aquap/AppData/Local/Temp/observations-coverage-confirmed-status.json',
  )
  const tests = json('C:/Users/aquap/AppData/Local/Temp/observations-coverage-confirmed-tests.json')
  write('baseline.json', {
    baselineHead: base.baselineHead,
    command: base.command,
    exitCode: base.exitCode,
    files: base.files,
    tests: base.tests,
    scopes: base.scopes,
    rawCoverageSummarySha256: sha(rawBaseline),
    thresholdsSource: 'vitest.config.mts',
    thresholdsSourceSha256: sha(fs.readFileSync(path.join(root, 'vitest.config.mts'))),
  })
  write('coverage-evidence.json', {
    format: 'enterprise-observations-coverage-evidence',
    version: 1,
    productSourceComparison:
      'selected source equals baseline HTML source after trailing whitespace normalization',
    classification:
      'actual production UoW/SQL/registered audit with synthetic customer/demo data; no customer acceptance',
    run: status,
    tests: {
      total: tests.numTotalTests,
      passed: tests.numPassedTests,
      failed: tests.numFailedTests,
      pending: tests.numPendingTests,
    },
    rawOwningSummarySha256: sha(fs.readFileSync(path.join(native, 'coverage-summary.json'))),
    rawOwningCoverageSha256: sha(fs.readFileSync(path.join(native, 'coverage-final.json'))),
    perFile,
    limitation:
      'Only baseline uncovered locations with corresponding positive native branch hit counts are proven. HTML marker absence alone is not evidence. Owning run is a subset and does not certify combined global thresholds.',
  })
  write('native-selected-branches.json', nativeSelected)
  write(
    'acceptance-tests.json',
    tests.testResults.flatMap((s) =>
      s.assertionResults.map((t) => ({
        file: path.relative(root, s.name).replaceAll('\\', '/'),
        name: t.fullName,
        status: t.status,
        durationMs: t.duration,
        failureMessages: t.failureMessages,
      })),
    ),
  )
  fs.copyFileSync(
    path.join(native, 'coverage-summary.json'),
    path.join(report, 'owning-coverage-summary.json'),
  )
  fs.copyFileSync(
    'C:/Users/aquap/AppData/Local/Temp/observations-coverage-confirmed-tests.json',
    path.join(report, 'owning-tests.json'),
  )
  console.log(
    JSON.stringify(
      {
        tests: {
          total: tests.numTotalTests,
          passed: tests.numPassedTests,
          failed: tests.numFailedTests,
        },
        perFile: perFile.map((f) => ({
          file: f.file,
          baseline: f.baseline,
          owning: f.owning,
          resolvedHtmlAnnotations: f.resolvedHtmlAnnotations,
        })),
        run: status,
      },
      null,
      2,
    ),
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
