import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import {
  CalculateRevision,
  type CalculateRevisionDependencies,
} from './calculation/calculate-revision'
import {
  resolveCalculationReferences,
  scopedReferenceData,
  type ResolvedReferences,
} from './calculation/resolve-calculation-references'
import { PlatformError } from './platform-errors'
import type { ScenarioInputParser } from './ports/scenario-input-parser'
import type { ProjectTransactionalPorts } from './ports/unit-of-work'
import type { StoredScenario, StoredRevision, RunInsert } from './ports/project-repositories'
import type { RequestContext } from './request-context'
import { revisionInputHash } from './revision-input-hash'
import { hardwareSourcesOf, type HardwareSources } from '@/application/scenario/hardware-references'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { quotaViolation, type QuotaName } from '@/domain/platform/quotas'
import type { RevisionAssumptions, RevisionSource } from '@/domain/platform/projects/revision'

export interface RevisionInputRequest {
  readonly input: unknown
  readonly note?: string
  readonly assumptions?: Partial<RevisionAssumptions>
  readonly client?: { readonly engineVersion: string; readonly calculationKey: string }
}

/** 개정본을 저장하는 조직과 행위자, 이전 개정본의 계산 스냅숏이다. 참조 해석이 계약 범위와 철회 상태를 확인한다. */
export interface RevisionReferenceScope {
  readonly organizationId: string
  readonly actorUserId: string | null
  /** 같은 계산 스냅숏을 유지하는 개정·복제이면 이전 ID다. 새 선택이면 null이다. */
  readonly keptReleaseId: string | null
}

type ReferencePorts = Pick<
  ProjectTransactionalPorts,
  'referenceData' | 'catalogMetadata' | 'releaseReferences' | 'modelPerformanceSnapshots'
>

export interface PreparedRevisionInput {
  readonly input: ScenarioInput
  /** 해석한 구체 참조다. 참조 조회 포트가 없는 시험용 저장소에서는 null이다. */
  readonly references: ResolvedReferences | null
  readonly inputHash: string
  readonly inputSizeBytes: number
  readonly note: string
  readonly assumptions: RevisionAssumptions
  readonly client: RevisionInputRequest['client']
}

/** 하드웨어 대안의 벤치마크 저장소(benchmarks, candidates)는 형식 4의 하드웨어 대안을 검사하고, 계산할 때 필요하다. */
export interface RevisionWriterDependencies extends HardwareSources {
  readonly parser: ScenarioInputParser
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly timer: CalculateRevisionDependencies['timer']
  readonly commitSha?: string | null
  readonly reportBuilder?: CalculateRevisionDependencies['reportBuilder']
}

export interface WrittenRevision {
  readonly scenario: StoredScenario
  readonly revision: StoredRevision
  readonly run: RunInsert
  readonly matchesClient: boolean | null
}

/** 사용량의 조회와 쓰기는 같은 잠금·트랜잭션 안에서 수행한다. */
export function assertQuota(quota: QuotaName, used: number, increment = 1): void {
  const violation = quotaViolation(quota, used, increment)
  if (violation !== null)
    throw new PlatformError('QUOTA_EXCEEDED', undefined, { details: violation })
}

export function matchesClient(
  run: RunInsert,
  client: RevisionInputRequest['client'],
): boolean | null {
  return client === undefined
    ? null
    : run.status === 'completed' &&
        run.engineVersion === client.engineVersion &&
        run.calculationKey === client.calculationKey
}

/** 생성·개정·복제·가져오기가 공유하는 정규화, 한도 확인과 불변 개정 저장 절차다. */
export class RevisionWriter {
  constructor(private readonly dependencies: RevisionWriterDependencies) {}

  /**
   * 입력을 정규화하고, 참조를 해석한 뒤 해석한 범위의 기준정보로 검사한다. 범위를 지정하지 않으면 조직 계약을 선택할 수
   * 없고, 모든 참조를 새 선택으로 확인한다.
   */
  async prepare(
    request: RevisionInputRequest,
    tx: ReferencePorts,
    scope: RevisionReferenceScope | null = null,
  ): Promise<PreparedRevisionInput> {
    const metadata = revisionMetadata(request)
    const input = this.dependencies.parser.parse(request.input)
    let normalized: ScenarioInput
    try {
      normalized = normalizeStoredScenarioInput(input)
    } catch {
      await this.validate(input, scopedReferenceData(tx, null).referenceData)
      throw new PlatformError('INVALID_SCENARIO')
    }
    const inputSizeBytes = new TextEncoder().encode(canonicalJson(normalized)).byteLength
    if (inputSizeBytes > 256 * 1024)
      throw new PlatformError('VALIDATION_FAILED', '정규화한 시나리오 입력은 256KB 이하여야 한다.')
    const references =
      tx.releaseReferences === undefined
        ? null
        : await resolveCalculationReferences(
            {
              input: normalized,
              organizationId: scope?.organizationId ?? null,
              actorUserId: scope?.actorUserId ?? null,
              keptReleaseId: scope?.keptReleaseId ?? null,
            },
            tx.releaseReferences,
          )
    await this.validate(
      normalized,
      scopedReferenceData(tx, references).referenceData,
      tx.modelPerformanceSnapshots,
      scope,
    )
    return {
      ...metadata,
      input: normalized,
      references,
      inputSizeBytes,
      inputHash: await revisionInputHash(normalized, this.dependencies.hasher),
      client: request.client,
    }
  }

  /** 준비한 입력의 참조 범위로 고정한 기준정보 저장소다. 실험 평가처럼 저장 전에 다시 계산할 때 사용한다. */
  referenceDataFor(prepared: PreparedRevisionInput, tx: ReferencePorts) {
    return scopedReferenceData(tx, prepared.references).referenceData
  }

  private async validate(
    input: ScenarioInput,
    referenceData: ProjectTransactionalPorts['referenceData'],
    modelPerformance?: ProjectTransactionalPorts['modelPerformanceSnapshots'],
    scope?: RevisionReferenceScope | null,
  ): Promise<void> {
    try {
      await prepareScenario(input, {
        referenceData,
        hasher: this.dependencies.hasher,
        modelPerformance,
        ...(scope?.actorUserId == null
          ? {}
          : {
              performanceContext: {
                organizationId: scope.organizationId,
                actorUserId: scope.actorUserId,
              },
            }),
        ...hardwareSourcesOf(this.dependencies),
      })
    } catch (error) {
      if (error instanceof ApplicationError && error.code === 'INVALID_SCENARIO')
        throw new PlatformError('INVALID_SCENARIO', undefined, { fieldErrors: error.issues })
      if (error instanceof ApplicationError && error.code === 'RELEASE_NOT_FOUND')
        throw new PlatformError('RELEASE_NOT_FOUND')
      throw error
    }
  }

  async write(
    context: RequestContext,
    scenario: StoredScenario,
    prepared: PreparedRevisionInput,
    tx: ProjectTransactionalPorts,
    source: RevisionSource = 'editor',
  ): Promise<WrittenRevision> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const userId = context.actor.userId
    const user = await tx.users.findById(userId, true)
    if (user === null || user.deletedAt !== null) throw new PlatformError('UNAUTHENTICATED')
    const usage = await tx.usage.lockForUpdate(scenario.organizationId)
    if (usage === null) throw new PlatformError('INTEGRITY_VIOLATION')
    assertQuota(
      'revisionsPerScenario',
      await tx.revisions.countByScenario(scenario.organizationId, scenario.id),
    )
    assertQuota('revisionsPerOrganization', usage.revisionCount)
    assertQuota(
      'revisionsPerUser24Hours',
      await tx.revisions.countCreatedBySince(
        userId,
        new Date(context.now.getTime() - 24 * 60 * 60 * 1000),
      ),
    )
    const revision: StoredRevision = {
      id: this.dependencies.ids.next(),
      organizationId: scenario.organizationId,
      scenarioId: scenario.id,
      number: scenario.latestRevisionNumber + 1,
      parentRevisionId: scenario.latestRevisionId,
      input: prepared.input,
      inputSchemaVersion: prepared.input.schemaVersion,
      inputHash: prepared.inputHash,
      inputSizeBytes: prepared.inputSizeBytes,
      referenceReleaseId: prepared.input.releaseId,
      note: prepared.note,
      assumptions: prepared.assumptions,
      source,
      createdBy: userId,
      createdAt: context.now,
      requestId: context.requestId,
    }
    const run = await new CalculateRevision({
      ...scopedReferenceData(tx, prepared.references),
      modelPerformance: tx.modelPerformanceSnapshots,
      performanceContext: { organizationId: scenario.organizationId, actorUserId: userId },
      hasher: this.dependencies.hasher,
      timer: this.dependencies.timer,
      commitSha: this.dependencies.commitSha,
      reportBuilder: this.dependencies.reportBuilder,
      ...hardwareSourcesOf(this.dependencies),
    }).execute({
      id: this.dependencies.ids.next(),
      organizationId: scenario.organizationId,
      revisionId: revision.id,
      input: prepared.input,
      references: prepared.references,
      requestedBy: userId,
      requestId: context.requestId,
      createdAt: context.now,
    })
    const storedBytes = prepared.inputSizeBytes + (run.resultSizeBytes ?? 0)
    assertQuota('storageBytesPerOrganization', usage.storedBytes, storedBytes)
    await tx.revisions.insert(revision)
    if (
      !(await tx.scenarios.setLatestRevision(
        scenario.organizationId,
        scenario.id,
        scenario.latestRevisionId,
        revision.id,
        revision.number,
        context.now,
      ))
    )
      throw new PlatformError('REVISION_CONFLICT')
    await tx.usage.add(scenario.organizationId, 1, storedBytes)
    await tx.runs.insert(run)
    return {
      revision,
      run,
      scenario: {
        ...scenario,
        latestRevisionId: revision.id,
        latestRevisionNumber: revision.number,
        updatedAt: context.now,
      },
      matchesClient: matchesClient(run, prepared.client),
    }
  }
}

function revisionMetadata(request: RevisionInputRequest) {
  const note = request.note ?? ''
  const owner = request.assumptions?.owner ?? ''
  const memo = request.assumptions?.memo ?? ''
  const openItems = request.assumptions?.openItems ?? []
  if (
    typeof note !== 'string' ||
    typeof owner !== 'string' ||
    typeof memo !== 'string' ||
    note.length > 500 ||
    owner.length > 100 ||
    memo.length > 2000 ||
    !Array.isArray(openItems) ||
    openItems.length > 20 ||
    openItems.some(
      (item) => typeof item !== 'string' || item.trim().length < 1 || item.length > 200,
    )
  )
    throw new PlatformError('VALIDATION_FAILED', '개정 메모와 가정의 길이를 확인한다.')
  return {
    note: note.trim(),
    assumptions: {
      owner: owner.trim(),
      memo: memo.trim(),
      openItems: openItems.map((item) => item.trim()),
    },
  }
}
