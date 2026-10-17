import type { Clock } from '@/application/ports/clock'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  IngestionTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  INGESTION_PAGE_RESERVE_MS,
  INGESTION_TIME_BUDGET_MS,
  ingestionRunDto,
  type ExecuteSourceRun,
} from './execute-source-run'
import { collectProblemOf, scheduledSource, type CreateIngestionRun } from './ingestion-runs'

/** 일일 수집에서 동시에 진행하는 실행 수다. */
export const DAILY_COLLECTION_CONCURRENCY = 2
/** 한 번의 일일 수집이 먼저 재개하는 이전 실행의 최대 수다. */
const UNFINISHED_LIMIT = 20

export type DailyRunOutcome =
  | 'executed'
  | 'post_processing_only'
  | 'already_completed'
  | 'in_progress'
  | 'not_started'
  | 'error'

export interface DailyCollectionDto {
  /** 예약 실행의 UTC 날짜(YYYY-MM-DD)다. */
  readonly date: string
  readonly runs: readonly (IngestionRunDto & { readonly outcome: DailyRunOutcome })[]
}

export interface DailyCollectionOptions {
  /** 수집할 출처를 고른다. 출처 그룹별 예약 작업(2D 7-4)이 사용하며, 생략하면 모든 자동 수집 출처다. */
  readonly include?: (source: CatalogSourceRecord) => boolean
  /** 요청 전체의 시간 예산이 끝나는 시각이다. 생략하면 시작 시각에 예산을 더한 시각이다. */
  readonly deadline?: Date
}

export interface RunDailyCollectionDependencies {
  readonly pipeline?: {
    shouldCollect(source: CatalogSourceRecord): Promise<boolean>
    pendingRuns(): Promise<readonly IngestionRunDto[]>
  }
  readonly unitOfWork: UnitOfWork<IngestionTransactionalPorts>
  readonly connectors: SourceConnectorResolver
  readonly create: Pick<CreateIngestionRun, 'execute'>
  readonly executor: Pick<ExecuteSourceRun, 'execute'>
  readonly clock: Clock
  /** 요청 전체의 시간 예산이다. 시험은 짧은 값을 사용한다. */
  readonly budgetMs?: number
}

/**
 * 인증한 일일 예약 수집이다(UC19). 먼저 이전 날짜의 끝나지 않은 실행을 오래된 순서로 재개하고, 다음으로 자동 수집을
 * 등록한 공개 출처마다 UTC 날짜의 예약 실행을 만든다(같은 날짜는 같은 실행). 실행은 동시에 2개까지 진행하며, 남은
 * 시간이 페이지 1개의 예비 시간보다 적으면 새 실행을 시작하지 않는다. 한 출처의 실패는 다른 출처와 현재 가격 포인터에
 * 영향을 주지 않는다.
 */
export class RunDailyCollection {
  constructor(private readonly dependencies: RunDailyCollectionDependencies) {}

  async execute(
    context: RequestContext,
    options: DailyCollectionOptions = {},
  ): Promise<DailyCollectionDto> {
    const { unitOfWork, connectors, create, clock } = this.dependencies
    const startedAt = new Date(clock.now())
    const deadline =
      options.deadline ??
      new Date(startedAt.getTime() + (this.dependencies.budgetMs ?? INGESTION_TIME_BUDGET_MS))
    const date = context.now.toISOString().slice(0, 10)
    const { sources, unfinished } = await unitOfWork.run(async (tx) => ({
      sources: await tx.ingestion.listSources('scheduled'),
      unfinished: await tx.ingestion.listUnfinishedRuns('scheduled', startedAt, UNFINISHED_LIMIT),
    }))
    const include = options.include ?? (() => true)
    const eligible = sources.filter(
      (source) =>
        scheduledSource(source) && include(source) && collectProblemOf(source, connectors) === null,
    )
    const collectable: typeof eligible = []
    for (const source of eligible)
      if (!this.dependencies.pipeline || (await this.dependencies.pipeline.shouldCollect(source)))
        collectable.push(source)
    const collectableIds = new Set(collectable.map((source) => source.id))
    const queue: IngestionRunDto[] = unfinished
      .filter((run) => collectableIds.has(run.sourceId))
      .map((run: IngestionRunRecord) => ingestionRunDto(run))
    for (const pending of (await this.dependencies.pipeline?.pendingRuns()) ?? [])
      if (collectableIds.has(pending.sourceId) && !queue.some((run) => run.runId === pending.runId))
        queue.push(pending)
    for (const source of collectable) {
      if (queue.some((run) => run.sourceId === source.id)) continue
      const run = await create.execute(context, {
        sourceId: source.id,
        slot: date,
        trigger: 'schedule',
      })
      if (!queue.some((item) => item.runId === run.runId)) queue.push(run)
    }

    const results = new Map<string, IngestionRunDto & { readonly outcome: DailyRunOutcome }>()
    let next = 0
    const worker = async () => {
      while (next < queue.length) {
        const run = queue[next++]!
        results.set(run.runId, await this.runOne(context, run, deadline))
      }
    }
    await Promise.all(Array.from({ length: DAILY_COLLECTION_CONCURRENCY }, worker))
    return { date, runs: queue.map((run) => results.get(run.runId)!) }
  }

  private async runOne(
    context: RequestContext,
    run: IngestionRunDto,
    deadline: Date,
  ): Promise<IngestionRunDto & { readonly outcome: DailyRunOutcome }> {
    if (run.status === 'completed' && !this.dependencies.pipeline)
      return { ...run, outcome: 'already_completed' }
    const now = new Date(this.dependencies.clock.now())
    if (now.getTime() + INGESTION_PAGE_RESERVE_MS > deadline.getTime())
      return { ...run, outcome: 'not_started' }
    try {
      const result = await this.dependencies.executor.execute(context, run.runId, { deadline })
      return {
        ...result,
        outcome: run.status === 'completed' ? 'post_processing_only' : 'executed',
      }
    } catch (error) {
      if (error instanceof PlatformError && error.code === 'INGESTION_RUN_IN_PROGRESS')
        return { ...run, outcome: 'in_progress' }
      // 저장 실패 같은 오류도 다른 출처의 결과를 지우지 않는다. 실행은 lease 만료 뒤 다음 호출이 재개한다.
      const code = error instanceof PlatformError ? error.code : 'INTERNAL_ERROR'
      return { ...run, lastErrorCode: code, outcome: 'error' }
    }
  }
}
