import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { cpus, platform, release, totalmem } from 'node:os'
import { performance } from 'node:perf_hooks'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import type { EvaluatePortfolioInput } from '@/application/enterprise/dtos/portfolio-evaluation'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import {
  reproduceTcaForArtifact,
  ARCHIVED_TCA_ARTIFACT_HASH,
} from '@/infrastructure/tca/engine-artifact-registry'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import {
  computeAlternativeRevisionHash,
  computeDecisionCaseRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { fixture, id } from '../unit/domain/tca/ledger-fixture'
import {
  caseRevision,
  makeAlternative,
  serviceRevision,
  uid,
  won,
  metadata,
  decisionScope,
} from '../unit/domain/enterprise/decision-fixtures'
import { syntheticScenario } from '../support/application'

const hashAdapter = process.env.ENTERPRISE_BENCHMARK_HASHER ?? 'node'
assert.ok(['node', 'javascript'].includes(hashAdapter), '허용된 해시 어댑터만 계측한다.')
const hasher = hashAdapter === 'node' ? new NodeSha256Hasher() : new Sha256Hasher()
const largePeriod = { start: '2026-09-01T00:00:00Z', end: '2028-09-01T00:00:00Z', timeZone: 'UTC' }

function tcaInput() {
  const f = fixture(),
    workloadIds = Array.from({ length: 50 }, (_, i) => id(10000 + i))
  const boundaryInput = {
    ...f.boundary,
    target: { type: 'project' as const, projectId: id(9000), workloadIds },
    categoryScope: f.boundary.categoryScope.map((r) =>
      r.categoryId === 'facility_energy'
        ? { ...r, status: 'not_applicable' as const, reason: '합성 API 원장에 시설 원가 없음' }
        : r,
    ),
    expectedInputs: [],
  }
  const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
  const lines: CostLineRevision[] = Array.from({ length: 1000 }, (_, i) => {
    const base = f.ledger.lines[i % 10]!
    const value = {
      ...base,
      id: id(20000 + i),
      entityId: id(30000 + i),
      economicEventId: id(40000 + i),
      sourceLineKey: `synthetic-cost-${i}`,
      scope: { kind: 'direct_workload' as const, projectWorkloadId: workloadIds[i % 50]! },
    }
    return { ...value, payloadHash: computeTcaRevisionHash(value) }
  })
  const ledgerInput = { ...f.ledger, lines },
    ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
  const workloads = workloadIds.map((workloadId) => ({
    ...syntheticScenario().workloads[0]!,
    workloadId,
  }))
  const selection = Object.fromEntries(
    workloadIds.map((workloadId, i) => [workloadId, `synthetic-option-${i % 20}`]),
  )
  const input: ScenarioInput7 = {
    ...syntheticScenario({ workloads, selection, baselineSelection: selection }),
    schemaVersion: 7,
    tca: {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
    },
  }
  assert.equal(lines.length, 1000)
  assert.equal(workloads.length, 50)
  assert.equal(new Set(Object.values(selection)).size, 20)
  return { input, boundary, ledger }
}

async function portfolioInput(): Promise<{
  input: EvaluatePortfolioInput
  services: readonly BusinessServiceRevision[]
}> {
  const services = Array.from({ length: 100 }, (_, i) => {
    const r = {
      ...serviceRevision,
      ...metadata(100000 + i, 110000 + i),
      effectivePeriod: largePeriod,
    }
    return { ...r, payloadHash: computeBusinessServiceRevisionHash(r) }
  })
  const alternatives: AlternativeRevision[] = [],
    choices: EvaluatePortfolioInput['portfolio']['choices'][number][] = []
  const decisionDocuments: EvaluatePortfolioInput['decisionDocuments'][number][] = []
  const selectedChoiceIds: string[] = []
  let costNumber = 0
  for (let c = 0; c < 30; c++) {
    const caseId = uid(120000 + c),
      targets = Array.from({ length: 4 }, (_, j) => {
        const s = services[(c * 4 + j) % 100]!
        return {
          ...decisionScope,
          type: 'service' as const,
          serviceId: s.entityId,
          serviceRevisionId: s.id,
        }
      })
    const group = Array.from({ length: 3 }, (_, a): AlternativeRevision => {
      const n = c * 3 + a,
        base = makeAlternative(130000 + n),
        lineCount = n < 20 ? 223 : 222
      const source = base.components[0]!.costLines[0]!
      const lines = Array.from({ length: lineCount }, () => {
        const key = costNumber++
        return {
          ...source,
          id: uid(200000 + key),
          economicEventId: uid(300000 + key),
          sourceLineKey: `synthetic-source-${key}`,
          period: largePeriod,
          cost: {
            ...source.cost,
            ...(source.cost.status === 'calculated' ? { value: won('100') } : {}),
          },
        }
      })
      const r: AlternativeRevision = {
        ...base,
        caseRevisionId: caseId,
        period: largePeriod,
        components: targets.map((target, j) => ({
          ...base.components[0]!,
          id: uid(400000 + n * 4 + j),
          target,
          period: largePeriod,
          costLines: lines.filter((_, i) => i % 4 === j),
        })),
        outcome: { ...base.outcome, quantity: { ...base.outcome.quantity, period: largePeriod } },
      }
      return { ...r, payloadHash: computeAlternativeRevisionHash(r) }
    })
    const caseValue = {
      ...caseRevision,
      id: caseId,
      entityId: uid(121000 + c),
      targets,
      period: largePeriod,
      baselineAlternativeRevisionId: group[0]!.id,
      alternativeRevisionIds: group.map((r) => r.id),
    }
    const fixedCase = { ...caseValue, payloadHash: computeDecisionCaseRevisionHash(caseValue) }
    const document = await evaluateDecision(
      { caseRevision: fixedCase, alternatives: group },
      hasher,
    )
    const evaluationRunId = uid(500000 + c)
    decisionDocuments.push({ evaluationRunId, document })
    group.forEach((alternative, a) => {
      const choice = {
        id: uid(510000 + c * 3 + a),
        caseRevisionId: caseId,
        alternativeRevisionId: alternative.id,
        evaluationRunId,
        evaluationFingerprint: document.fingerprint,
        startsAt: largePeriod.start,
        readyAt: largePeriod.start,
        scale: '1',
        laborRoleId: 'engineer',
        required: false,
        dependsOnChoiceIds: [],
        exclusiveGroupId: null,
        resourceUsageRevisionIds: [],
      }
      choices.push(choice)
      if (a === 1) selectedChoiceIds.push(choice.id)
    })
    alternatives.push(...group)
  }
  assert.equal(costNumber, 20000)
  const value: EvaluatePortfolioInput['portfolio'] = {
    ...metadata(600000, 600001),
    ...decisionScope,
    name: '합성 100업무30안건 검토',
    purpose: '한 조합의 고정 평가 성능 계측',
    period: largePeriod,
    currency: 'KRW',
    baselineRevisionId: null,
    choices,
    selectedChoiceIds,
    resourcePoolRevisionIds: [],
    constraints: [],
  }
  const portfolio = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
  const input = { portfolio, alternatives, resources: [], usages: [], decisionDocuments }
  assert.equal(
    new Set(
      alternatives.flatMap((a) =>
        a.components.map((c) => (c.target?.type === 'service' ? c.target.serviceId : null)),
      ),
    ).size,
    100,
  )
  assert.equal(alternatives.length, 90)
  assert.equal(decisionDocuments.length, 30)
  assert.equal(selectedChoiceIds.length, 30)
  return { input, services }
}

async function measure(name: string, work: () => Promise<unknown>, targetMs: number) {
  const samples: {
    iteration: number
    elapsedMs: number
    heapUsed: number
    rss: number
    responseBytes: number
  }[] = []
  const coldStart = performance.now(),
    first = await work(),
    coldMs = performance.now() - coldStart
  const responseBytes = Buffer.byteLength(JSON.stringify(first))
  for (let i = 0; i < 30; i++) {
    const start = performance.now(),
      value = await work(),
      elapsedMs = performance.now() - start
    assert.deepEqual(value, first, '고정 입력의 결과가 반복 계측 중 변경되면 안 된다.')
    const memory = process.memoryUsage()
    samples.push({
      iteration: i + 1,
      elapsedMs,
      heapUsed: memory.heapUsed,
      rss: memory.rss,
      responseBytes,
    })
  }
  const sorted = samples.map((r) => r.elapsedMs).toSorted((a, b) => a - b)
  const p50 = sorted[14]!,
    p95 = sorted[28]!
  return {
    name,
    coldMs,
    warmSamples: 30,
    p50,
    p95,
    targetMs,
    targetPassed: p95 <= targetMs,
    externalApiCalls: 0,
    sqlQueries: 0,
    responseBytes,
    documentHash: await hasher.sha256Hex(JSON.stringify(first)),
    calculationResultHash:
      typeof first === 'object' &&
      first !== null &&
      'resultHash' in first &&
      typeof first.resultHash === 'string'
        ? first.resultHash
        : null,
    samples,
  }
}
async function main() {
  const tca = tcaInput()
  const tcaMeasured = await measure(
    'fixed_tc_result3_1000_rows_50_workloads_20_selected_option_ids',
    () => evaluateTca(tca, hasher),
    300,
  )
  const portfolio = await portfolioInput()
  const portfolioMeasured = await measure(
    'fixed_portfolio1_100_services_30_cases_90_alternatives_24_months_20000_sources',
    () => evaluatePortfolioReview(portfolio.input, hasher),
    2000,
  )
  const tcNative = await evaluateTca(tca, new NodeSha256Hasher())
  const tcPortable = await evaluateTca(tca, new Sha256Hasher())
  const tcArchived = await reproduceTcaForArtifact(
    {
      version: 3,
      engineVersion: 'tca-1.0.0',
      policyVersion: 'tca-recognition/1',
      engineArtifactHash: ARCHIVED_TCA_ARTIFACT_HASH,
    },
    tca,
    new NodeSha256Hasher(),
  )
  const portfolioNative = await evaluatePortfolioReview(portfolio.input, new NodeSha256Hasher())
  const portfolioPortable = await evaluatePortfolioReview(portfolio.input, new Sha256Hasher())
  assert.deepEqual(tcNative, tcPortable, '서버 교체 후 고정 TC 문서 전체가 같아야 한다.')
  assert.deepEqual(
    tcNative.result,
    tcArchived.result,
    '시간대 최적화가 원가·완결성·분모의 의미를 바꾸면 안 된다.',
  )
  assert.deepEqual(
    portfolioNative,
    portfolioPortable,
    '서버 교체 후 고정 Portfolio 문서 전체가 같아야 한다.',
  )
  const results = [tcaMeasured, portfolioMeasured]
  const report = {
    format: 'ai-cost-dashboard/enterprise-performance-evidence',
    version: 1,
    capturedAt: new Date().toISOString(),
    environment: {
      platform: platform(),
      release: release(),
      node: process.version,
      cpu: cpus()[0]?.model,
      logicalCpus: cpus().length,
      totalMemory: totalmem(),
      browser: null,
      runtime: 'standalone-node',
      concurrentWork:
        process.env.ENTERPRISE_BENCHMARK_CONCURRENT_WORK ?? 'none-started-by-this-run',
      hashAdapter,
    },
    fixture: {
      dataMode: 'demo',
      syntheticDependency: true,
      actualCustomerData: false,
      tcaCostRows: tca.ledger.lines.length,
      tcaWorkloads: tca.input.workloads.length,
      selectedOptionIds: 20,
      enterpriseServices: portfolio.services.length,
      cases: 30,
      alternativesPerCase: 3,
      selectedChoices: 30,
      months: 24,
      sourceCostRows: 20000,
    },
    compatibility: {
      tcDocumentEqual: true,
      portfolioDocumentEqual: true,
      archivedTcaResultEqual: true,
      currentTcaArtifactHash: tcNative.engineArtifactHash,
      archivedTcaArtifactHash: ARCHIVED_TCA_ARTIFACT_HASH,
    },
    measurement:
      'TC를 먼저 최초 평가한 뒤 warm30, Portfolio 자료를 준비한 뒤 그 평가와 warm30을 측정한다. 모듈 수입·fixture 준비·사후 어댑터/보관엔진 동등성 검사는 타이머 밖이다. coldMs는 첫 평가이며 프로세스 기동·DB·HTTP cold start가 아니다.',
    scope:
      '고정 자료를 공급한 순수 평가·문서 생성. DB/HTTP/권한 검사/수입/UI와 전체 최적 조합 검색은 계측하지 않는다. TC20개option은 선택ID이며 공급가격·Goodput 평가20회를 의미하지 않는다.',
    results,
  }
  const output = resolve(
    process.env.ENTERPRISE_BENCHMARK_REPORT ??
      'docs/operations/enterprise-ai-economics/performance/local-scaled-evaluations.json',
  )
  await mkdir(resolve(output, '..'), { recursive: true })
  await writeFile(output, JSON.stringify(report, null, 2) + '\n')
  process.stdout.write(
    JSON.stringify(
      results.map(({ name, coldMs, p50, p95, targetMs, targetPassed }) => ({
        name,
        coldMs,
        p50,
        p95,
        targetMs,
        targetPassed,
      })),
      null,
      2,
    ) + '\n',
  )
  if (results.some((r) => !r.targetPassed)) process.exitCode = 1
}
void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
