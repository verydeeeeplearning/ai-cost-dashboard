import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { cpus, platform, release, totalmem } from 'node:os'
import { performance } from 'node:perf_hooks'
import {
  createTokenSupplyChainPerformanceFixture,
  SUPPLY_CHAIN_PERFORMANCE_WORKLOADS,
  type SupplyChainPerformanceSeedProgress,
} from '../support/token-supply-chain-performance'
import { callRoute, type RouteResponse } from '../support/http'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type { EvidenceTransferPreviewDto } from '@/application/enterprise/dtos/evidence-transfers'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'

type Operation = 'summary' | 'preview' | 'enqueue'
interface Sample {
  readonly operation: Operation
  readonly phase: 'cold' | 'warm'
  readonly index: number
  readonly elapsedMs: number
  readonly responseBytes: number | null
  readonly httpStatus: number | null
  readonly correct: boolean
  readonly error: string | null
  readonly heapUsed: number
  readonly rss: number
}
const targets: Record<Operation, number> = { summary: 2000, preview: 3000, enqueue: 2000 }
const operations: readonly Operation[] = ['summary', 'preview', 'enqueue']
const allocation: Record<Operation, number> = { summary: 7, preview: 7, enqueue: 6 }
const p95 = (values: readonly number[]) =>
  values.length === 0
    ? null
    : [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!
const summary = (operation: Operation, samples: readonly Sample[]) => {
  const selected = samples.filter((row) => row.operation === operation && row.phase === 'warm')
  const correct = selected.filter((row) => row.correct)
  const elapsed =
    correct.length === selected.length && selected.length === allocation[operation]
      ? p95(selected.map((row) => row.elapsedMs))
      : null
  return {
    operation,
    samples: selected.length,
    expectedSamples: allocation[operation],
    correctSamples: correct.length,
    p95Ms: elapsed,
    targetMs: targets[operation],
    status:
      selected.length === 0
        ? 'unexecuted'
        : elapsed === null
          ? 'failed'
          : elapsed <= targets[operation]
            ? 'passed'
            : 'failed',
    targetPassed: elapsed === null ? null : elapsed <= targets[operation],
    errors: selected
      .filter((row) => !row.correct)
      .map((row) => ({ index: row.index, httpStatus: row.httpStatus, error: row.error })),
  }
}

/** 통계 자기검사는 HTTP 성능 증거가 아닙니다. 실패 요청을 제거해서 PASS를 만드는 것을 막습니다. */
function selfCheck() {
  assert.equal(p95([]), null)
  assert.equal(p95([1, 2, 3, 4, 5, 6, 7]), 7)
  assert.equal(summary('enqueue', []).status, 'unexecuted')
  const sample: Sample = {
    operation: 'enqueue',
    phase: 'warm',
    index: 0,
    elapsedMs: 1,
    responseBytes: null,
    httpStatus: 403,
    correct: false,
    error: 'forbidden',
    heapUsed: 0,
    rss: 0,
  }
  const invalid = summary(
    'enqueue',
    Array.from({ length: 6 }, (_, index) => ({ ...sample, index })),
  )
  assert.equal(invalid.status, 'failed')
  assert.equal(invalid.p95Ms, null)
  assert.equal(invalid.targetPassed, null)
}

async function main() {
  selfCheck()
  const capturedAt = new Date().toISOString()
  const output = resolve(
    process.env.TSC_PERFORMANCE_OUTPUT ??
      `docs/operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-${Date.now()}-${randomUUID()}.json`,
  )
  const samples: Sample[] = []
  const seedStarted = performance.now()
  let seedMs: number | null = null
  let fixture: Awaited<ReturnType<typeof createTokenSupplyChainPerformanceFixture>> | undefined
  let failure: string | null = null
  let failureStackFrames: readonly string[] = []
  let seedProgress: SupplyChainPerformanceSeedProgress | null = null
  let batchMs: number | null = null
  let seedQueries: unknown = null
  let warmQueries: unknown = null
  let persistedCounts: unknown = null
  const admitted: { readonly jobId: string; readonly caseIndex: number }[] = []
  try {
    fixture = await createTokenSupplyChainPerformanceFixture((value) => {
      seedProgress = value
    })
    seedMs = performance.now() - seedStarted
    persistedCounts = fixture.persistedCounts
    seedQueries = fixture.queryCounter.snapshot()
    const f = fixture
    const base = `/api/organizations/${f.scope.organizationId}/enterprise`
    const invoke = (operation: Operation, index: number): Promise<RouteResponse> => {
      const value = f.cases[index % f.cases.length]!
      const params = { organizationId: f.scope.organizationId, caseId: value.caseId }
      if (operation === 'summary')
        return callRoute(
          f.home,
          f.fixture.request(`${base}/views/decision-home?dataMode=demo&filter=all&limit=50`),
          { organizationId: f.scope.organizationId },
        )
      if (operation === 'preview')
        return callRoute(
          f.preview,
          f.fixture.request(
            `${base}/decision-cases/${value.caseId}/evidence-transfers/preview`,
            'POST',
            {
              dataMode: 'demo',
              format: 'token-supply-chain/1',
              version: 1,
              expectedCaseRevisionId: value.caseRevisionId,
              requirementRevisionId: value.requirementRevisionId,
              selection: f.selection,
            },
          ),
          params,
        )
      return callRoute(
        f.enqueue,
        f.fixture.request(
          `${base}/decision-cases/${value.caseId}/supply-chain-analyses`,
          'POST',
          {
            dataMode: 'demo',
            contractVersion: 'token-supply-chain/1',
            expectedCaseRevisionId: value.caseRevisionId,
            expectedCostBasis: 'period_cost',
            scenarioIds: [value.scenarioId],
          },
          randomUUID(),
        ),
        params,
      )
    }
    const check = async (operation: Operation, index: number, response: RouteResponse) => {
      const value = f.cases[index % f.cases.length]!
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      assert.equal(
        response.status,
        operation === 'enqueue' ? 202 : 200,
        JSON.stringify(response.body),
      )
      if (operation === 'summary') {
        const body = response.body as DecisionHomeDto
        assert.equal(body.format, 'ai-cost-dashboard/decision-home')
        assert.equal(body.context.organizationId, f.scope.organizationId)
        assert.equal(body.context.dataMode, 'demo')
        assert.equal(body.workItems.summary.all, SUPPLY_CHAIN_PERFORMANCE_WORKLOADS)
        assert.equal(body.workItems.items.length, SUPPLY_CHAIN_PERFORMANCE_WORKLOADS)
        assert.equal(Object.keys(body.caseLinks).length, SUPPLY_CHAIN_PERFORMANCE_WORKLOADS)
        assert(
          Object.values(body.caseLinks).every(
            (link) =>
              link.contractVersion === 'token-supply-chain/1' &&
              f.cases.some(
                (row) => row.caseId === link.caseId && row.frozen.id === link.evaluationRunId,
              ),
          ),
        )
      } else if (operation === 'preview') {
        const body = response.body as EvidenceTransferPreviewDto
        assert.equal(body.caseId, value.caseId)
        assert.equal(body.caseRevisionId, value.caseRevisionId)
        assert.equal(body.requirementRevisionId, value.requirementRevisionId)
        assert.deepEqual(body.selection, f.selection)
        assert.equal(body.executionEligible, false)
        assert.equal(body.checks.length, 4)
        assert(body.checks.every((row) => row.state === 'unknown'))
        assert(body.publicEvidence.length > 0)
      } else {
        const body = response.body as DecisionAnalysisJobView
        assert.equal(body.organizationId, f.scope.organizationId)
        assert.equal(body.dataMode, 'demo')
        assert(body.input.analysisKind === 'supply_chain_comparison')
        assert.equal(body.input.caseId, value.caseId)
        assert.equal(body.input.caseRevisionId, value.caseRevisionId)
        assert.equal(body.input.format, 'token-supply-chain-draft')
        assert.deepEqual(body.input.scenarioIds, [value.scenarioId])
        assert.equal(body.input.scenarioSelection, 'explicit')
        admitted.push({ jobId: body.jobId, caseIndex: index % f.cases.length })
      }
    }
    const measure = async (operation: Operation, phase: Sample['phase'], index: number) => {
      const started = performance.now()
      let elapsedMs: number
      let response: RouteResponse | undefined
      let error: string | null = null
      let correct = false
      try {
        response = await invoke(operation, index)
        elapsedMs = performance.now() - started
        // 정합성 검사는 HTTP 응답을 읽고 파싱한 시간 뒤입니다. 별도 DB 조회로 latency를 늘리지 않습니다.
        await check(operation, index, response)
        correct = true
      } catch (caught) {
        elapsedMs = performance.now() - started
        error = caught instanceof Error ? caught.message : 'HTTP 계측 실패'
      }
      const memory = process.memoryUsage()
      samples.push({
        operation,
        phase,
        index,
        elapsedMs,
        responseBytes: response ? Buffer.byteLength(JSON.stringify(response.body)) : null,
        httpStatus: response?.status ?? null,
        correct,
        error,
        heapUsed: memory.heapUsed,
        rss: memory.rss,
      })
    }
    // cold 표기는 seed 뒤 첫 계측입니다. 특히 N06은 seed에서 이미 사용했으므로 실제 cold start가 아닙니다.
    for (const operation of operations) await measure(operation, 'cold', 49)
    f.queryCounter.resetWindow()
    const warmStarted = performance.now()
    await Promise.all(
      operations.flatMap((operation) =>
        Array.from({ length: allocation[operation] }, (_, index) =>
          measure(operation, 'warm', index),
        ),
      ),
    )
    batchMs = performance.now() - warmStarted
    warmQueries = f.queryCounter.snapshot()
    // 접수 완료의 실제 저장 pin을 재확인합니다. job 실행·완료는 측정 범위가 아닙니다.
    const actor = await f.fixture.deps.currentActor.current()
    for (const entry of admitted) {
      const job = await f.analyses.jobs.read(
        { actor, now: f.deps.requestNow(), requestId: randomUUID() },
        f.scope,
        entry.jobId,
      )
      assert(job.input.analysisKind === 'supply_chain_comparison')
      assert.deepEqual(job.input.scenarioIds, [f.cases[entry.caseIndex]!.scenarioId])
      assert.equal(job.input.caseRevisionId, f.cases[entry.caseIndex]!.caseRevisionId)
    }
    assert.equal(admitted.length, 7)
  } catch (caught) {
    if (seedMs === null) seedMs = performance.now() - seedStarted
    failure = caught instanceof Error ? caught.message : '등록·계측 미완료'
    failureStackFrames =
      caught instanceof Error
        ? (caught.stack
            ?.split('\n')
            .filter((line) => /^\s*at\s/.test(line))
            .slice(0, 8) ?? [])
        : []
  } finally {
    try {
      await fixture?.close()
    } catch (caught) {
      const closeError = caught instanceof Error ? caught.message : 'fixture 종료 실패'
      failure = failure === null ? closeError : `${failure}; ${closeError}`
    }
  }
  const results = operations.map((operation) => summary(operation, samples))
  const passed =
    failure === null &&
    samples.filter((row) => row.phase === 'cold').every((row) => row.correct) &&
    results.every((row) => row.status === 'passed')
  const report = {
    format: 'ai-cost-dashboard/token-supply-chain-performance-evidence',
    version: 1,
    capturedAt,
    status: passed ? 'passed' : 'failed',
    failure,
    failureStackFrames,
    seedProgress,
    seedMs,
    seedQueries,
    batchMs,
    warmQueries,
    results,
    samples,
    measurement: {
      method: 'node-performance-now-handler-response-text-and-json',
      transport: 'in-process-real-request-response-route-handler',
      server: false,
      browser: false,
      tlsOrNetworkMeasured: false,
      standaloneProcessColdStartMeasured: false,
      coldSamples: 3,
      coldMeaning:
        'seed 뒤 handler별 첫 계측입니다. N06은 seed에서 이미 사용했고 process/module cold start는 측정하지 않습니다.',
      warmConcurrentRequests: 20,
      allocation,
      percentile: 'nearest_rank_ceil_0.95_n',
      smallSampleLimit:
        'summary/preview n=7, enqueue n=6이므로 p95는 각 표본 최댓값입니다. 안정적인 운영 SLO 보장은 아닙니다.',
      enqueueScope:
        'N06 현재 권리·등록 자료 resolve·접수 저장·202 응답; job 완료 시간은 제외합니다.',
      queryCounterScope:
        'Drizzle logger callback입니다. PostgreSQL wire 전체 SQL·외부 DB 성능을 뜻하지 않습니다.',
    },
    fixture: {
      businessDatabases: 1,
      databaseEngine: 'PGlite-memory',
      migrationTemplateSeparateFromWorkloadDatabase: true,
      workloads: SUPPLY_CHAIN_PERFORMANCE_WORKLOADS,
      persistedCounts,
      authorizationTime: fixture?.deps.requestNow().toISOString() ?? null,
      registeredQualityDatasets: 0,
      quality: 'unknown',
      actualCustomerData: false,
      dataMode: 'demo',
      syntheticDependency: true,
      suppliedCosts: 'unknown',
      allocatedCapacity: 'unknown',
      externalApiCalls: 0,
      customerOrOperatingWrites: false,
      sqlWrites: 'isolated-memory-fixture-only',
    },
    environment: {
      node: process.version,
      platform: platform(),
      release: release(),
      cpu: cpus()[0]?.model ?? null,
      logicalCpus: cpus().length,
      totalMemory: totalmem(),
      finalMemory: process.memoryUsage(),
      concurrentExternalWork:
        process.env.ENTERPRISE_BENCHMARK_CONCURRENT_WORK ?? 'unknown-not-measured',
      storageGuardEvidence:
        '별도 root runner start/result 기록입니다. 이 스크립트가 예약 잠금이나 저장 상한을 보증하지 않습니다.',
    },
  }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  process.stdout.write(
    JSON.stringify(
      {
        output,
        status: report.status,
        seedMs,
        batchMs,
        results,
        failure,
        failureStackFrames,
        seedProgress,
      },
      null,
      2,
    ) + '\n',
  )
  if (!passed) process.exitCode = 1
}
void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : '성능 증거 저장 실패')
  process.exitCode = 1
})
