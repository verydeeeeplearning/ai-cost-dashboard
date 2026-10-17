import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { Clock } from '@/application/ports/clock'
import type { ByteHasher, Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ScheduledCheck } from '@/application/platform/ports/scheduled-checks'
import {
  ExecuteSourceRun,
  INGESTION_TIME_BUDGET_MS,
} from '@/application/platform/use-cases/ingestion/execute-source-run'
import {
  CreateIngestionRun,
  ResumeSourceRun,
} from '@/application/platform/use-cases/ingestion/ingestion-runs'
import { RunDailyCollection } from '@/application/platform/use-cases/ingestion/run-daily-collection'
import type { RunReferenceDataPipeline } from '@/application/reference-data/run-reference-data-pipeline'
import { retryDisposition } from '@/domain/reference-data/pipeline-policy'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteHandler,
} from '@/infrastructure/http/route'

export type IngestionRouteId = 'I2' | 'I5' | 'I6'

/**
 * 예약 수집의 실행 조건이다. secret은 Vercel Cron이 보내는 CRON_SECRET이고, production과 enabled가 모두 참일 때만
 * 수집한다. 미리보기 배포와 DB 복원 확인 배포는 enabled를 끄므로, 같은 키로 호출해도 수집하지 않는다.
 */
export interface IngestionCronSettings {
  readonly secret: string | null
  readonly production: boolean
  readonly enabled: boolean
}

/**
 * 출처 그룹별 예약 작업의 구성이다(2D 7-4). names는 등록한 그룹 이름이고, groupOf는 커넥터 종류의 그룹이며, checks는
 * 그룹의 수집 뒤에 실행하는 확인 작업(집계기 교차 검증, 성능 자료 변경 확인)이다.
 */
export interface IngestionGroupSettings {
  readonly names: readonly string[]
  readonly groupOf: (connectorType: string) => string | null
  readonly checks: (group: string) => readonly ScheduledCheck[]
}

export interface IngestionRouteDependencies extends MutationRouteDependencies<CatalogTransactionalPorts> {
  readonly pipeline?: RunReferenceDataPipeline
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher & ByteHasher
  readonly connectors: SourceConnectorResolver
  readonly clock: Clock
  readonly cron: IngestionCronSettings
  readonly groups?: IngestionGroupSettings
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,200}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CRON_SOURCE: RequestContext['actor'] = { kind: 'system', source: 'catalog_cron' }

const contextOf = (ctx: MutationContext<unknown, CatalogTransactionalPorts>): RequestContext => ({
  actor: ctx.actor,
  requestId: ctx.requestId,
  now: ctx.now,
})

/** 길이가 달라도 비교 시간이 같도록 해시를 비교한다. */
function sameSecret(actual: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(actual), digest(expected))
}

/**
 * 수집 실행(I2), 재개(I5), 일일 예약 수집(I6) API다. I2와 I5는 실행 ID를 짧은 트랜잭션으로 확정한 뒤, 요청 안에서
 * 외부 수집을 기다리고 결과를 반환한다. 같은 멱등 키의 I2 재전송은 같은 실행을 반환하며, 다시 수집하지 않는다. I6은
 * 사용자 세션을 사용하지 않고 CRON_SECRET의 Bearer만 인정한다. 또한 I6에 group을 지정하면 해당 출처 그룹만 수집하고,
 * 남은 시간 안에서 그룹의 확인 작업을 실행한다(2D 7-4). 그룹을 지정하지 않으면 모든 자동 수집 출처를 수집한다.
 */
export function createIngestionRoutes(
  dependencies: IngestionRouteDependencies,
): Readonly<Record<IngestionRouteId, RouteHandler>> {
  const collector = new ExecuteSourceRun(dependencies)
  const pipelineStatus = async (runId: string) => {
    if (!dependencies.pipeline) return {}
    const execution = await dependencies.unitOfWork.run(
      (tx) => tx.pipeline?.find(runId) ?? Promise.resolve(null),
    )
    return execution ? { pipelineExecution: execution } : {}
  }
  const executor: Pick<ExecuteSourceRun, 'execute'> = {
    execute: async (context, runId, options = {}) => {
      const deadline =
        options.deadline ??
        new Date(Date.parse(dependencies.clock.now()) + INGESTION_TIME_BUDGET_MS)
      const result = await collector.execute(context, runId, { deadline })
      await dependencies.pipeline?.advance(context, runId, deadline)
      return { ...result, ...(await pipelineStatus(runId)) }
    },
  }
  const create = new CreateIngestionRun({ ...dependencies, executor })
  const resume = new ResumeSourceRun({ ...dependencies, executor })
  const daily = new RunDailyCollection({ ...dependencies, create, executor })

  return {
    I2: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/ingestion/runs',
        schema: z.strictObject({ sourceId: z.string().regex(UUID) }),
        // 실행 ID가 멱등 기록 역할을 하므로, 공통 멱등 저장 대신 멱등 키를 실행 키에 사용한다.
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          if (ctx.idempotencyKey === null || !IDEMPOTENCY_KEY.test(ctx.idempotencyKey))
            throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const context = contextOf(ctx)
          if (dependencies.pipeline) {
            const source = await dependencies.unitOfWork.run((tx) =>
              tx.ingestion.findSource(ctx.body.sourceId),
            )
            if (source && !(await dependencies.pipeline.allowManualCollection(source)))
              throw new PlatformError(
                'VALIDATION_FAILED',
                '출처의 저장·공개 이용 조건을 먼저 확인해야 합니다.',
              )
          }
          const run = await create.execute(context, {
            sourceId: ctx.body.sourceId,
            slot: ctx.idempotencyKey,
            trigger: 'manual',
          })
          if (run.duplicate) {
            if (run.status === 'completed') await dependencies.pipeline?.advance(context, run.runId)
            return { status: 200, body: { ...run, ...(await pipelineStatus(run.runId)) } }
          }
          const result = await executor.execute(context, run.runId)
          return { status: 201, body: { ...result, duplicate: false } }
        },
      },
      dependencies,
    ),
    I5: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/ingestion/runs/:runId/resume',
        schema: z.strictObject({}),
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          const runId = ctx.params.runId
          if (typeof runId !== 'string' || !UUID.test(runId)) throw new PlatformError('NOT_FOUND')
          const context = contextOf(ctx)
          if (dependencies.pipeline) {
            const run = await dependencies.unitOfWork.run((tx) => tx.ingestion.findRun(runId))
            if (run) {
              const source = await dependencies.unitOfWork.run((tx) =>
                tx.ingestion.findSource(run.sourceId),
              )
              if (source && !(await dependencies.pipeline.allowManualCollection(source)))
                throw new PlatformError('FORBIDDEN', '현재 출처 이용 조건을 먼저 확인해야 합니다.')
              if (run.status !== 'completed' && retryDisposition(run.lastErrorCode, 0) === 'held')
                throw new PlatformError(
                  'INGESTION_NOT_RESUMABLE',
                  '구조·권리 문제를 해결한 뒤 새 수집을 실행해야 합니다.',
                )
            }
          }
          const result = await resume.execute(context, runId)
          if (result.status === 'completed') await dependencies.pipeline?.advance(context, runId)
          return { status: 200, body: { ...result, ...(await pipelineStatus(runId)) } }
        },
      },
      dependencies,
    ),
    I6: defineRoute(
      {
        method: 'GET',
        route: '/api/internal/ingestion/daily',
        requires: ['database'],
        handle: async ({ request, requestId }) => {
          const { secret, production, enabled } = dependencies.cron
          if (secret === null || secret === '') throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          const authorization = request.headers.get('authorization') ?? ''
          if (!sameSecret(authorization, `Bearer ${secret}`))
            throw new PlatformError('UNAUTHENTICATED')
          if (!production || !enabled) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          const group = new URL(request.url).searchParams.get('group')
          const groups = dependencies.groups
          if (group !== null && (groups === undefined || !groups.names.includes(group)))
            throw new PlatformError('VALIDATION_FAILED', '등록한 출처 그룹이 아니다.')
          const now = dependencies.requestNow?.() ?? new Date()
          const context = { actor: CRON_SOURCE, requestId, now }
          if (group === null || groups === undefined)
            return { status: 200, body: await daily.execute(context) }
          const deadline = new Date(
            new Date(dependencies.clock.now()).getTime() + INGESTION_TIME_BUDGET_MS,
          )
          const collected = await daily.execute(context, {
            include: (source) => groups.groupOf(source.connectorType) === group,
            deadline,
          })
          const checks = []
          // 확인 작업은 수집 뒤에 순서대로 실행하고, 각 작업이 남은 시간을 확인한다.
          for (const check of groups.checks(group)) {
            if (
              dependencies.pipeline &&
              (!collected.runs.some(
                (run) => run.outcome === 'executed' && run.status === 'completed',
              ) ||
                !(await dependencies.pipeline.allowScheduledCheck(check.checkType)))
            )
              continue
            checks.push(await check.execute(now, deadline))
          }
          return { status: 200, body: { ...collected, group, checks } }
        },
      },
      dependencies,
    ),
  }
}
