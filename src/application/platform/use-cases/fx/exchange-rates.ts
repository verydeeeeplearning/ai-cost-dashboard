import type { FieldIssue } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type {
  CreatedFxRevisionDto,
  FxPolicyDto,
  FxRevisionDto,
  OrganizationFxDto,
  PublicFxRevisionsDto,
} from '@/application/platform/dtos/exchange-rates'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FxRevisionPayload, FxRevisionRecord } from '@/application/platform/ports/fx-revisions'
import type { FxTransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import { Decimal } from '@/domain/value-objects/decimal'

/** D4에 따라 환율은 1 USD당 대상 통화 금액이다. */
export const FX_BASE_CURRENCY = 'USD'
/** 기준일이 요청일보다 이 일수를 넘게 오래되면 오래된 자료로 표시한다. */
export const FX_STALE_DAYS = 7
const DAY_MS = 86_400_000
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const CURRENCY = /^[A-Z]{3}$/
const MAX_LIST = 100

/** YYYY-MM-DD 형식이고 달력에 있는 날짜인지 확인한다. */
export function isCalendarDate(text: string): boolean {
  const match = DATE.exec(text)
  if (match === null) return false
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return date.toISOString().slice(0, 10) === text
}

const today = (now: Date) => now.toISOString().slice(0, 10)

/** 개정의 응답이다. 기준일과 요청일(UTC)의 차이가 7일을 넘으면 stale이다. */
export function fxRevisionDto(record: FxRevisionRecord, now: Date): FxRevisionDto {
  const age =
    (Date.parse(`${today(now)}T00:00:00.000Z`) - Date.parse(`${record.asOf}T00:00:00.000Z`)) /
    DAY_MS
  return {
    revisionId: record.revisionId,
    from: record.from,
    to: record.to,
    rate: record.rate,
    asOf: record.asOf,
    provider: record.provider,
    scope: record.scope.kind,
    createdAt: record.createdAt.toISOString(),
    stale: age > FX_STALE_DAYS,
  }
}

const invalid = (issues: readonly FieldIssue[]) =>
  new PlatformError('VALIDATION_FAILED', undefined, { fieldErrors: issues })
const issue = (path: string, code: string, message: string): FieldIssue => ({
  path,
  code,
  message,
})

/** 방향은 USD 기준이고, 대상 통화는 ISO 4217 형식이며 기준 통화와 달라야 한다. */
function directionIssues(from: string, to: string): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (from !== FX_BASE_CURRENCY)
    issues.push(issue('from', 'FX_DIRECTION_UNSUPPORTED', '1 USD당 환율만 사용한다'))
  if (!CURRENCY.test(to) || to === FX_BASE_CURRENCY)
    issues.push(issue('to', 'INVALID_CURRENCY', 'USD가 아닌 ISO 4217 통화 코드가 아니다'))
  return issues
}

export interface PublicFxQuery {
  readonly from: string
  readonly to: string
  readonly asOfUntil?: string
  readonly limit?: number
}

/**
 * 공개 fx 개정을 조회한다(UC29, L1). 익명 요청도 읽을 수 있고, 최신 기준일부터 반환한다. 조회는 저장한 입력을 최신 값으로
 * 바꾸지 않는다.
 */
export class ReadPublicFxRevisions {
  constructor(private readonly unitOfWork: UnitOfWork<FxTransactionalPorts>) {}

  async execute(
    context: Pick<RequestContext, 'now'>,
    query: PublicFxQuery,
  ): Promise<PublicFxRevisionsDto> {
    const issues = directionIssues(query.from, query.to)
    if (query.asOfUntil !== undefined && !isCalendarDate(query.asOfUntil))
      issues.push(issue('asOf', 'INVALID_DATE', 'YYYY-MM-DD 날짜가 아니다'))
    if (issues.length > 0) throw invalid(issues)
    const records = await this.unitOfWork.run((tx) =>
      tx.fxRevisions.list({
        organizationId: null,
        from: query.from,
        to: query.to,
        ...(query.asOfUntil === undefined ? {} : { asOfUntil: query.asOfUntil }),
        limit: Math.min(query.limit ?? 30, MAX_LIST),
      }),
    )
    return {
      from: query.from,
      to: query.to,
      status: records.length === 0 ? 'no_data' : 'available',
      items: records.map((record) => fxRevisionDto(record, context.now)),
    }
  }
}

/** 조직 구성원이 기본 정책과 조직 수동 기준을 조회한다(UC29, L2). */
export class ReadOrganizationFx {
  constructor(private readonly unitOfWork: UnitOfWork<FxTransactionalPorts>) {}

  execute(context: RequestContext, organizationId: string): Promise<OrganizationFxDto> {
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'contract.read')
      const policy = await tx.fxPolicies.get(organizationId)
      const records = await tx.fxRevisions.list({
        organizationId,
        from: FX_BASE_CURRENCY,
        to: 'KRW',
        limit: MAX_LIST,
      })
      const current =
        policy.revisionId === null ? null : await tx.fxRevisions.find(policy.revisionId)
      return {
        policy,
        defaultRevision: current === null ? null : fxRevisionDto(current, context.now),
        items: records
          .filter(({ scope }) => scope.kind === 'organization')
          .map((record) => fxRevisionDto(record, context.now)),
      }
    })
  }
}

export interface CreateOrganizationFxInput {
  readonly from: string
  readonly to: string
  readonly rate: string
  readonly asOf: string
  readonly reason: string
}

/**
 * 관리자가 조직 수동 기준을 만든다(UC30, L3). 방향·양수 값·요청일 이전의 기준일·사유를 확인해 불변 fx 개정을 추가한다.
 * 같은 값의 개정이 이미 있으면 새로 만들지 않고 기존 개정을 반환한다. 기본 정책은 바꾸지 않는다.
 */
export class CreateOrganizationFx {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<FxTransactionalPorts>
      readonly ids: IdGenerator
      readonly hasher: Hasher
    },
  ) {}

  async execute(
    context: RequestContext,
    organizationId: string,
    input: CreateOrganizationFxInput,
    transaction?: FxTransactionalPorts | null,
  ): Promise<CreatedFxRevisionDto> {
    const run = <T>(work: (tx: FxTransactionalPorts) => Promise<T>) =>
      transaction === null || transaction === undefined
        ? this.dependencies.unitOfWork.run(work)
        : work(transaction)
    return run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'contract.manage')
      const payload = validatedManualFx(input, context.now)
      const scope = { kind: 'organization', organizationId } as const
      const logicalKey = `fx:${payload.from}:${payload.to}`
      const hash = await contentHash(payload, this.dependencies.hasher)
      const id = this.dependencies.ids.next()
      const created = await tx.fxRevisions.addVerified([
        {
          id,
          scope,
          logicalKey,
          payload,
          contentHash: hash,
          evidenceIds: [],
          createdBy: { kind: 'user', userId: userIdOf(context) },
          createdAt: context.now,
        },
      ])
      const stored = await tx.fxRevisions.findByContent(scope, logicalKey, hash)
      if (stored === null) throw new PlatformError('INTEGRITY_VIOLATION')
      if (created > 0)
        await recordAuditEvent(
          context,
          {
            organizationId,
            action: 'fx.manual_created',
            targetId: stored.revisionId,
            reason: input.reason.trim(),
            details: { revisionId: stored.revisionId, rate: payload.rate, asOf: payload.asOf },
          },
          tx.audit,
        )
      return { revision: fxRevisionDto(stored, context.now), created: created > 0 }
    })
  }
}

function validatedManualFx(input: CreateOrganizationFxInput, now: Date): FxRevisionPayload {
  const issues = directionIssues(input.from, input.to)
  let rate: string | null = null
  try {
    const value = Decimal.parse(input.rate)
    if (value.isPositive()) rate = value.toString()
  } catch {
    rate = null
  }
  if (rate === null) issues.push(issue('rate', 'OUT_OF_RANGE', '0보다 큰 10진 값이어야 한다'))
  if (!isCalendarDate(input.asOf))
    issues.push(issue('asOf', 'INVALID_DATE', 'YYYY-MM-DD 날짜가 아니다'))
  else if (input.asOf > today(now))
    issues.push(issue('asOf', 'FUTURE_DATE', '기준일은 요청일보다 뒤일 수 없다'))
  const reason = input.reason.trim()
  if (reason.length === 0 || reason.length > 500)
    issues.push(issue('reason', 'REQUIRED', '1~500자의 사유를 입력한다'))
  if (issues.length > 0) throw invalid(issues)
  return { from: input.from, to: input.to, rate: rate!, asOf: input.asOf, provider: 'organization' }
}

function userIdOf(context: RequestContext): string {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  return context.actor.userId
}

export interface SetOrganizationFxPolicyInput {
  readonly expectedRevisionId: string | null
  readonly revisionId: string | null
}

/**
 * 관리자가 조직의 기본 환율을 바꾼다(UC31, L4). 공개 개정 또는 같은 조직의 수동 기준만 선택할 수 있고, 다른 조직의 개정과
 * 없는 개정은 같은 오류로 거부한다. 현재 정책이 예상 개정과 다르면 409로 거부한다. 새 기본값은 새 입력에만 적용하며, 저장한
 * 입력과 승인에는 소급하지 않는다.
 */
export class SetOrganizationFxPolicy {
  constructor(private readonly unitOfWork: UnitOfWork<FxTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    input: SetOrganizationFxPolicyInput,
    transaction?: FxTransactionalPorts | null,
  ): Promise<FxPolicyDto> {
    const run = <T>(work: (tx: FxTransactionalPorts) => Promise<T>) =>
      transaction === null || transaction === undefined
        ? this.unitOfWork.run(work)
        : work(transaction)
    return run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'contract.manage', true)
      if (input.revisionId !== null) {
        const revision = await tx.fxRevisions.find(input.revisionId)
        const visible =
          revision !== null &&
          (revision.scope.kind === 'public' ||
            revision.scope.organizationId.toLowerCase() === organizationId.toLowerCase())
        if (!visible)
          throw invalid([
            issue('revisionId', 'FX_REVISION_NOT_FOUND', '선택할 수 있는 환율 개정이 없다'),
          ])
      }
      const result = await tx.fxPolicies.replace(
        organizationId,
        input.expectedRevisionId,
        input.revisionId,
        userIdOf(context),
        context.now,
      )
      if (!result.ok)
        throw new PlatformError('FX_POLICY_CONFLICT', undefined, {
          details: { currentRevisionId: result.currentRevisionId },
        })
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'fx.policy_changed',
          targetId: organizationId,
          details: {
            previousRevisionId: input.expectedRevisionId ?? '',
            revisionId: input.revisionId ?? '',
            generation: result.generation,
          },
        },
        tx.audit,
      )
      return { revisionId: input.revisionId, generation: result.generation }
    })
  }
}
