import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertEnterpriseWriterEnabled,
  type EnterpriseCapabilities,
} from '@/application/enterprise/capabilities'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertCostBoundaryRevision,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import { assertCostLineRevision, type CostLineRevision } from '@/domain/tca/cost-line'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { requireTcaEvidenceAccess } from './evidence-access'
import { requireTcaLedgerReadAccess } from './ledger-read-access'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import {
  projectPublicPriceLine,
  type TcaPublicRateInput,
  type TcaProjectedPublicRateLine,
} from './public-price-source'

import type { TcaBoundaryFields, TcaAssumptionLineFields } from './ledger-fields'
import { projectUnitChargeLine, type TcaUnitChargeFields } from './unit-charge-source'
export type { TcaBoundaryFields, TcaAssumptionLineFields } from './ledger-fields'
export interface TcaLedgerEdit {
  readonly scope: EnterpriseScope
  readonly ledgerId: string | null
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
  readonly boundary: TcaBoundaryFields
  readonly lines: readonly TcaAssumptionLineFields[]
  readonly publicRates?: readonly TcaPublicRateInput[]
  readonly unitCharges?: readonly TcaUnitChargeFields[]
}
export interface TcaLedgerView extends EnterpriseScope {
  readonly ledgerId: string
  readonly generation: number
  readonly boundary: CostBoundaryRevision
  readonly revision: CostLedgerRevision
}
export interface TcaLedgerCommandDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** 경계·비용행·head·감사는 한 transaction에 저장하며 TC 실행은 별도 명시 명령이다. */
export class TcaLedgerCommands {
  constructor(private readonly d: TcaLedgerCommandDependencies) {}
  private metadata(
    c: RequestContext,
    scope: EnterpriseScope,
    userId: string,
    previous?: CostBoundaryRevision | CostLineRevision | CostLedgerRevision | null,
  ) {
    return {
      ...scope,
      id: this.d.ids.next(),
      entityId: previous?.entityId ?? this.d.ids.next(),
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: c.now.toISOString(),
      createdBy: userId,
    }
  }
  private async prior(
    tx: EnterpriseReadPorts,
    scope: EnterpriseScope,
    ledgerId: string,
    revisionId: string,
  ) {
    const revision = await tx.costLedgers.getLedgerRevision(scope, revisionId)
    if (!revision || !same(revision.entityId, ledgerId)) throw new PlatformError('NOT_FOUND')
    const boundary = await tx.costLedgers.getBoundaryRevision(scope, revision.boundaryRevisionId)
    if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
    return { revision, boundary }
  }
  private async resolveLines(
    tx: EnterpriseReadPorts,
    boundary: CostBoundaryRevision,
    input: TcaLedgerEdit,
  ): Promise<readonly TcaProjectedPublicRateLine[]> {
    const lines: TcaProjectedPublicRateLine[] = input.lines.map((fields) => ({
      ...fields,
      origin: 'manual_assumption',
      evidenceLevel: 'assumed',
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
    }))
    for (const charge of input.unitCharges ?? [])
      lines.push(await projectUnitChargeLine(tx.costLedgers, boundary, charge))
    for (const rate of input.publicRates ?? []) {
      if (
        boundary.target.type !== 'service' ||
        rate.evidence.scope !== 'public' ||
        rate.evidence.dataType !== 'official_price'
      )
        throw new PlatformError('VALIDATION_FAILED')
      if (!tx.costLedgers.readPriceReference) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const binding =
        (await tx.evidence.readFixedEvidenceBinding(
          { scope: 'public' },
          rate.evidence.revisionId,
          rate.evidence.applicabilityRevisionId,
          boundary.target.serviceRevisionId,
        )) ??
        (await tx.evidence.readFixedEvidenceBinding(
          { ...input.scope, scope: 'organization' },
          rate.evidence.revisionId,
          rate.evidence.applicabilityRevisionId,
          boundary.target.serviceRevisionId,
        ))
      if (
        !binding ||
        binding.source.sourceKind !== 'official_price' ||
        binding.evidence.referenceRevisionId === null ||
        binding.capture.storage.kind !== 'catalog'
      )
        throw new PlatformError(
          'VALIDATION_FAILED',
          '실제 저장한 공개 단가·원문·적용 개정이 필요합니다.',
        )
      const fixed = await tx.costLedgers.readPriceReference(
        input.scope,
        binding.evidence.referenceRevisionId,
      )
      if (
        !fixed ||
        !fixed.price.evidenceIds.includes(binding.capture.storage.evidenceId) ||
        Date.parse(fixed.createdAt) > Date.parse(boundary.createdAt)
      )
        throw new PlatformError('VALIDATION_FAILED')
      const line = projectPublicPriceLine(fixed.price, rate)
      if (fixed.price.currency !== boundary.reportingCurrency) {
        const fx =
          boundary.fxPolicyRevisionId === null
            ? null
            : await tx.costLedgers.readFxReference?.(input.scope, boundary.fxPolicyRevisionId)
        if (!fx || fx.from !== fixed.price.currency || fx.to !== boundary.reportingCurrency)
          throw new PlatformError('VALIDATION_FAILED', '가격 원통화의 고정 환율이 필요합니다.')
        lines.push({
          ...line,
          fx: {
            revisionId: fx.revisionId,
            fromCurrency: fx.from,
            toCurrency: fx.to,
            rate: fx.rate,
          },
        })
      } else lines.push(line)
    }
    if (
      lines.length > 1000 ||
      new Set(lines.map((line) => line.sourceLineKey)).size !== lines.length
    )
      throw new PlatformError('VALIDATION_FAILED')
    return lines
  }
  async authorizeReplay(c: RequestContext, input: TcaLedgerEdit, tx: EnterpriseTransactionalPorts) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo')
      throw new PlatformError(
        'ENGINE_VERSION_UNAVAILABLE',
        '수동 시연 비용 저장은 demo 모드에서만 제공합니다.',
      )
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: [],
    })
    if (input.ledgerId !== null) {
      const identity = await tx.costLedgers.getLedger(input.scope, input.ledgerId)
      if (!identity || input.expectedRevisionId === null) throw new PlatformError('NOT_FOUND')
      const old = await this.prior(tx, input.scope, input.ledgerId, input.expectedRevisionId)
      await requireTcaEvidenceAccess(tx, c, old.boundary, old.revision.lines, 'process')
    }
    const boundary: CostBoundaryRevision = {
      ...input.boundary,
      ...this.metadata(c, input.scope, actor.userId),
    }
    const plans = await this.resolveLines(tx, boundary, input)
    const keys = new Set(plans.map((line) => line.sourceLineKey))
    const lines: CostLineRevision[] = plans.map(({ includedInLineKey, ...fields }) => {
      if (includedInLineKey !== null && !keys.has(includedInLineKey))
        throw new PlatformError('VALIDATION_FAILED')
      return {
        ...fields,
        ...this.metadata(c, input.scope, actor.userId),
        boundaryRevisionId: boundary.id,
        economicEventId: this.d.ids.next(),
        includedInLineId: null,
      }
    })
    await requireTcaEvidenceAccess(tx, c, boundary, lines, 'process')
    return actor
  }
  async save(
    c: RequestContext,
    input: TcaLedgerEdit,
    tx: EnterpriseTransactionalPorts,
  ): Promise<TcaLedgerView> {
    const actor = await this.authorizeReplay(c, input, tx)
    const identity =
      input.ledgerId === null ? null : await tx.costLedgers.getLedger(input.scope, input.ledgerId)
    if (input.ledgerId !== null && !identity) throw new PlatformError('NOT_FOUND')
    if (
      identity &&
      (identity.generation !== input.expectedGeneration ||
        identity.currentRevisionId !== input.expectedRevisionId)
    )
      throw new PlatformError('STALE_REVISION')
    if (!identity && (input.expectedRevisionId !== null || input.expectedGeneration !== 0))
      throw new PlatformError('VALIDATION_FAILED')
    const previous =
      identity && input.expectedRevisionId !== null
        ? await this.prior(tx, input.scope, identity.id, input.expectedRevisionId)
        : null
    const value: CostBoundaryRevision = {
      ...input.boundary,
      ...this.metadata(c, input.scope, actor.userId, previous?.boundary),
    }
    assertCostBoundaryRevision(value)
    const boundary: CostBoundaryRevision = {
      ...value,
      payloadHash: await enterpriseRevisionHash(value, this.d.hasher),
    }
    const plans = await this.resolveLines(tx, boundary, input)
    const oldLines = new Map(previous?.revision.lines.map((line) => [line.sourceLineKey, line]))
    const keys = new Set(plans.map((line) => line.sourceLineKey))
    if (keys.size !== plans.length || plans.length > 1000)
      throw new PlatformError(
        'VALIDATION_FAILED',
        '비용 행의 원천 키는 중복 없이 최대1000개입니다.',
      )
    const base = new Map(
      plans.map(({ includedInLineKey, ...fields }) => {
        const old = oldLines.get(fields.sourceLineKey)
        const line: CostLineRevision = {
          ...fields,
          ...this.metadata(c, input.scope, actor.userId, old),
          schemaVersion: fields.unitCharge === undefined ? 1 : 2,
          boundaryRevisionId: boundary.id,
          economicEventId: old?.economicEventId ?? this.d.ids.next(),
          includedInLineId: null,
        }
        return [line.sourceLineKey, { line, includedInLineKey }] as const
      }),
    )
    const active = new Set<string>(),
      fixed = new Map<string, CostLineRevision>()
    const resolve = (key: string): CostLineRevision => {
      const existing = fixed.get(key)
      if (existing) return existing
      const entry = base.get(key)
      if (!entry || active.has(key) || active.size >= 64)
        throw new PlatformError(
          'VALIDATION_FAILED',
          '비용 포함 관계의 대상·순환·깊이를 확인해야 합니다.',
        )
      active.add(key)
      const parent = entry.includedInLineKey === null ? null : resolve(entry.includedInLineKey)
      const line: CostLineRevision = {
        ...entry.line,
        includedInLineId: parent?.entityId ?? null,
        economicEventId: parent?.economicEventId ?? entry.line.economicEventId,
      }
      assertCostLineRevision(line)
      active.delete(key)
      fixed.set(key, line)
      return line
    }
    const lines = await Promise.all(
      plans.map(async (fields) => {
        const line = resolve(fields.sourceLineKey)
        return { ...line, payloadHash: await enterpriseRevisionHash(line, this.d.hasher) }
      }),
    )
    const revisionValue: CostLedgerRevision = {
      ...this.metadata(c, input.scope, actor.userId, previous?.revision),
      boundaryRevisionId: boundary.id,
      lines,
    }
    const revision: CostLedgerRevision = {
      ...revisionValue,
      payloadHash: await enterpriseRevisionHash(revisionValue, this.d.hasher),
    }
    evaluateCostLedger(boundary, revision)
    if (!identity)
      await tx.costLedgers.insertLedger({
        ...input.scope,
        id: revision.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: c.now.toISOString(),
        updatedAt: c.now.toISOString(),
        createdBy: actor.userId,
      })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(input.scope, {
        revision,
        expectedRevisionId: input.expectedRevisionId,
        expectedGeneration: input.expectedGeneration,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    try {
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.cost_ledger_revised',
          targetId: revision.entityId,
          beforeRevisionId: previous?.revision.id ?? null,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: revision.revisionNo,
            dataMode: input.scope.dataMode,
            boundaryRevisionId: boundary.id,
            lineCount: lines.length,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return {
      ...input.scope,
      ledgerId: revision.entityId,
      generation: revision.revisionNo,
      boundary,
      revision,
    }
  }
  async read(
    c: RequestContext,
    scope: EnterpriseScope,
    ledgerId: string,
    revisionId: string | null,
  ): Promise<TcaLedgerView> {
    const request = {
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
      references: [],
    }
    const view = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      const identity = await tx.costLedgers.getLedger(scope, ledgerId)
      if (!identity || !identity.currentRevisionId) throw new PlatformError('NOT_FOUND')
      const fixed = await this.prior(tx, scope, ledgerId, revisionId ?? identity.currentRevisionId)
      await requireTcaLedgerReadAccess(tx, c, fixed.boundary, fixed.revision, this.d.hasher)
      return { ...scope, ledgerId, generation: identity.generation, ...fixed }
    })
    await this.d.currentAccess.requireReadAccess(request)
    await this.d.unitOfWork.readSnapshot((tx) =>
      requireTcaLedgerReadAccess(tx, c, view.boundary, view.revision, this.d.hasher),
    )
    return view
  }
  async readFixed(
    c: RequestContext,
    scope: EnterpriseScope,
    revisionId: string,
    expectedLedgerHash: string,
  ): Promise<TcaLedgerView> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(revisionId)
    if (!/^[0-9a-f]{64}$/.test(expectedLedgerHash)) throw new PlatformError('VALIDATION_FAILED')
    const request = {
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
      references: [],
    }
    const view = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      const revision = await tx.costLedgers.getLedgerRevision(scope, revisionId)
      if (!revision) throw new PlatformError('NOT_FOUND')
      const identity = await tx.costLedgers.getLedger(scope, revision.entityId)
      const boundary = await tx.costLedgers.getBoundaryRevision(scope, revision.boundaryRevisionId)
      if (!identity || !boundary) throw new PlatformError('INTEGRITY_VIOLATION')
      await requireTcaLedgerReadAccess(tx, c, boundary, revision, this.d.hasher)
      if (revision.payloadHash !== expectedLedgerHash) throw new PlatformError('REVISION_CONFLICT')
      return {
        ...scope,
        ledgerId: identity.id,
        generation: identity.generation,
        boundary,
        revision,
      }
    })
    await this.d.currentAccess.requireReadAccess(request)
    await this.d.unitOfWork.readSnapshot((tx) =>
      requireTcaLedgerReadAccess(tx, c, view.boundary, view.revision, this.d.hasher),
    )
    return view
  }
}
