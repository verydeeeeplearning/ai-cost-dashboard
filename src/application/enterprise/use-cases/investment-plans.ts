import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  reconcileContractConsumption,
  type ContractConsumptionInput,
} from '@/domain/enterprise/contract-consumption'
import { capitalPeriodCost, type CapitalPlan } from '@/domain/enterprise/capital-plan'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import type { CashEvent } from '@/domain/enterprise/contract-cash-schedule'
import {
  assertContractConsumptionRevision,
  assertCapitalPlanRevision,
  type CapitalPlanRevision,
} from '@/domain/enterprise/investment-plan-revisions'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { investmentToJson } from '../dtos/investment-json'
import type { EnterpriseDataReference } from '../access'
export type ConsumptionFields = Omit<
  ContractConsumptionInput,
  'closing' | keyof EnterpriseScope | 'events'
> & {
  readonly events: readonly Omit<
    ContractConsumptionInput['events'][number],
    keyof EnterpriseScope | 'contractRevision'
  >[]
}
type PlanFields<T> = T extends CapitalPlan ? Omit<T, keyof EnterpriseScope | 'revision'> : never
export interface CapitalFields {
  readonly name: string
  readonly plan: PlanFields<CapitalPlan>
  readonly period: CapitalPlanRevision['period']
  readonly recognitionMonths: number
  readonly managementPolicy: 'straight_line_management'
  readonly payments: readonly Omit<CashEvent, keyof EnterpriseScope | 'originRevision'>[]
  readonly quotedSale: {
    readonly event: Omit<CashEvent, keyof EnterpriseScope | 'originRevision'>
    readonly quotationEvidence: readonly import('@/domain/enterprise/context').EnterpriseEvidenceRef[]
  } | null
}
const required = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
const same = (a: string | null, b: string | null) => a?.toLowerCase() === b?.toLowerCase()
/** 사용자 가정은 계산·저장하되 고객 실측·실제 구매로 승격하지 않는다. */
export class EnterpriseInvestmentPlans {
  constructor(
    private readonly dependencies: {
      unitOfWork: EnterpriseUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      capabilities: EnterpriseCapabilities
    },
  ) {}
  private write<T>(
    tx: EnterpriseTransactionalPorts | null | undefined,
    work: (tx: EnterpriseTransactionalPorts) => Promise<T>,
  ) {
    return tx ? work(tx) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  private references(
    scope: EnterpriseScope,
    refs: readonly import('@/domain/enterprise/context').EnterpriseEvidenceRef[],
  ): EnterpriseDataReference[] {
    return refs.map((ref) =>
      ref.scope === 'public'
        ? { kind: 'public' }
        : {
            kind: 'organization',
            organizationId: ref.organizationId,
            dataKind:
              ref.dataType === 'commercial_contract'
                ? 'commercial_contract'
                : ref.dataType === 'organization_invoice'
                  ? 'billing'
                  : ['telemetry', 'labor_record'].includes(ref.dataType)
                    ? 'measurement'
                    : 'organization_reference',
          },
    )
  }
  private identity(
    context: RequestContext,
    scope: EnterpriseScope,
    userId: string,
  ): BusinessService {
    return {
      ...scope,
      id: this.dependencies.ids.next(),
      generation: 0,
      currentRevisionId: null,
      createdAt: context.now.toISOString(),
      updatedAt: context.now.toISOString(),
      createdBy: userId,
      archivedAt: null,
    }
  }
  private meta(
    context: RequestContext,
    scope: EnterpriseScope,
    userId: string,
    id: string,
    previous: EnterpriseRevision | null,
  ) {
    return {
      ...scope,
      id: this.dependencies.ids.next(),
      entityId: id,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: context.now.toISOString(),
      createdBy: userId,
    }
  }
  private async hash<T extends EnterpriseRevision>(value: T): Promise<T> {
    return {
      ...value,
      payloadHash: await this.dependencies.hasher.sha256Hex(
        canonicalJson(
          investmentToJson(
            Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'payloadHash')),
          ),
        ),
      ),
    }
  }
  private head(
    identity: BusinessService,
    input: { expectedRevisionId?: string | null; expectedGeneration?: number },
  ) {
    if (identity.archivedAt !== null) throw new PlatformError('NOT_FOUND')
    if (
      !same(identity.currentRevisionId, input.expectedRevisionId ?? null) ||
      identity.generation !== (input.expectedGeneration ?? 0)
    )
      throw new PlatformError('STALE_REVISION')
  }
  async reviseConsumption(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      contractId: string
      fields: ConsumptionFields
      entityId?: string
      expectedRevisionId?: string | null
      expectedGeneration?: number
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'commercial_contracts')
    return this.write(transaction, async (tx) => {
      const contract = required(
        await tx.commercialContracts.getRevision(
          input.scope,
          input.fields.contractRevision.revisionId,
        ),
      )
      if (!same(contract.entityId, input.contractId)) throw new PlatformError('NOT_FOUND')
      const references = [
        ...this.references(input.scope, contract.evidence),
        ...this.references(
          input.scope,
          input.fields.events.flatMap((event) => event.evidence),
        ),
      ]
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'commercial_contract.manage',
        references,
      })
      const identity = input.entityId
        ? required(await tx.investmentPlans.getConsumption(input.scope, input.entityId))
        : this.identity(context, input.scope, actor.userId)
      this.head(identity, input)
      const previous = identity.currentRevisionId
        ? required(
            await tx.investmentPlans.getConsumptionRevision(
              input.scope,
              identity.currentRevisionId,
            ),
          )
        : null
      let closing = Decimal.parse(input.fields.opening)
      for (const event of input.fields.events)
        closing =
          event.kind === 'addition'
            ? closing.plus(Decimal.parse(event.value))
            : closing.minus(Decimal.parse(event.value))
      const consumption: ContractConsumptionInput = {
        ...input.fields,
        ...input.scope,
        closing: closing.toString(),
        events: input.fields.events.map((event) => ({
          ...event,
          ...input.scope,
          contractRevision: input.fields.contractRevision,
        })),
      }
      const revision = await this.hash({
        ...this.meta(context, input.scope, actor.userId, identity.id, previous),
        consumption,
        replacesRevisionId: previous?.id ?? null,
      })
      assertContractConsumptionRevision(revision)
      if (!input.entityId) await tx.investmentPlans.insertConsumption(identity, contract.id)
      if (
        !(await tx.investmentPlans.saveConsumptionRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId ?? null,
          expectedGeneration: input.expectedGeneration ?? 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.contract_consumption_revised',
          targetId: identity.id,
          beforeRevisionId: previous?.id ?? null,
          afterRevisionId: revision.id,
          details: {
            contractRevisionId: contract.id,
            consumptionRevisionId: revision.id,
            generation: revision.revisionNo,
          },
        },
        tx.audit,
      )
      return {
        identity: {
          ...identity,
          currentRevisionId: revision.id,
          generation: revision.revisionNo,
          updatedAt: revision.createdAt,
        },
        revision,
        balance: reconcileContractConsumption(consumption),
        paymentCreated: false,
        confidence: contract.status === 'executed' ? 'contract_basis' : 'hypothesis',
      }
    })
  }
  async reviseCapital(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      fields: CapitalFields
      entityId?: string
      expectedRevisionId?: string | null
      expectedGeneration?: number
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'resources')
    return this.write(transaction, async (tx) => {
      if (input.fields.plan.confidence !== 'hypothesis')
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const refs = this.references(input.scope, [
        ...input.fields.plan.evidence,
        ...input.fields.payments.flatMap((payment) => payment.evidence),
        ...(input.fields.quotedSale?.quotationEvidence ?? []),
      ])
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'resource.manage',
        references: refs,
      })
      const identity = input.entityId
        ? required(await tx.investmentPlans.getCapitalPlan(input.scope, input.entityId))
        : this.identity(context, input.scope, actor.userId)
      this.head(identity, input)
      const previous = identity.currentRevisionId
        ? required(
            await tx.investmentPlans.getCapitalRevision(input.scope, identity.currentRevisionId),
          )
        : null
      const meta = this.meta(context, input.scope, actor.userId, identity.id, previous),
        origin = { entityId: identity.id, revisionId: meta.id }
      const plan: CapitalPlan = { ...input.fields.plan, ...input.scope, revision: origin }
      const event = (
        payment: Omit<CashEvent, keyof EnterpriseScope | 'originRevision'>,
      ): CashEvent => ({ ...payment, ...input.scope, originRevision: origin })
      const revision = await this.hash({
        ...meta,
        ...input.fields,
        plan,
        payments: input.fields.payments.map(event),
        quotedSale: input.fields.quotedSale
          ? {
              event: event(input.fields.quotedSale.event),
              quotationEvidence: input.fields.quotedSale.quotationEvidence,
            }
          : null,
      })
      assertCapitalPlanRevision(revision)
      if (!input.entityId) await tx.investmentPlans.insertCapitalPlan(identity)
      if (
        !(await tx.investmentPlans.saveCapitalRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId ?? null,
          expectedGeneration: input.expectedGeneration ?? 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.capital_plan_revised',
          targetId: identity.id,
          beforeRevisionId: previous?.id ?? null,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: revision.revisionNo,
            dataMode: input.scope.dataMode,
          },
        },
        tx.audit,
      )
      return {
        identity: {
          ...identity,
          currentRevisionId: revision.id,
          generation: revision.revisionNo,
          updatedAt: revision.createdAt,
        },
        revision,
        periodCost: capitalPeriodCost(plan, revision.recognitionMonths),
        cash: capitalCashSchedule(plan, revision.period, revision.payments, revision.quotedSale),
        purchaseExecuted: false,
        legalAccountingConfirmed: false,
      }
    })
  }
  async read(
    context: RequestContext,
    input: { scope: EnterpriseScope; entityId: string; revisionId?: string },
    kind: 'capital' | 'consumption',
  ) {
    let references: EnterpriseDataReference[] = []
    const action = kind === 'consumption' ? 'commercial_contract.read' : 'enterprise.read'
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action,
      })
      const identity = required(
        await (kind === 'capital'
          ? tx.investmentPlans.getCapitalPlan(input.scope, input.entityId)
          : tx.investmentPlans.getConsumption(input.scope, input.entityId)),
      )
      const revision = required(
        await (kind === 'capital'
          ? tx.investmentPlans.getCapitalRevision(
              input.scope,
              required(input.revisionId ?? identity.currentRevisionId),
            )
          : tx.investmentPlans.getConsumptionRevision(
              input.scope,
              required(input.revisionId ?? identity.currentRevisionId),
            )),
      )
      if (!same(revision.entityId, identity.id)) throw new PlatformError('NOT_FOUND')
      references =
        'plan' in revision
          ? this.references(input.scope, [
              ...revision.plan.evidence,
              ...revision.payments.flatMap((x) => x.evidence),
              ...(revision.quotedSale?.quotationEvidence ?? []),
            ])
          : this.references(
              input.scope,
              revision.consumption.events.flatMap((x) => x.evidence),
            )
      if ('consumption' in revision) {
        const contract = required(
          await tx.commercialContracts.getRevision(
            input.scope,
            revision.consumption.contractRevision.revisionId,
          ),
        )
        references.push(...this.references(input.scope, contract.evidence))
      }
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action,
        references,
      })
      return { identity, revision }
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action,
        references,
      })
      if (kind === 'capital')
        await tx.investmentPlans.getCapitalRevision(input.scope, result.revision.id)
      else await tx.investmentPlans.getConsumptionRevision(input.scope, result.revision.id)
    })
    return result
  }
  async authorizeReplay(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      entityId?: string
      expectedRevisionId?: string | null
      fields?: CapitalFields | ConsumptionFields
    },
    tx: EnterpriseTransactionalPorts,
    kind: 'capital' | 'consumption',
  ) {
    assertEnterpriseWriterEnabled(
      this.dependencies.capabilities,
      kind === 'capital' ? 'resources' : 'commercial_contracts',
    )
    let refs: EnterpriseDataReference[] = []
    if (input.fields)
      refs = this.references(
        input.scope,
        'plan' in input.fields
          ? [...input.fields.plan.evidence, ...input.fields.payments.flatMap((x) => x.evidence)]
          : input.fields.events.flatMap((x) => x.evidence),
      )
    if (input.expectedRevisionId) {
      const revision = required(
        await (kind === 'capital'
          ? tx.investmentPlans.getCapitalRevision(input.scope, input.expectedRevisionId)
          : tx.investmentPlans.getConsumptionRevision(input.scope, input.expectedRevisionId)),
      )
      if (!same(revision.entityId, input.entityId ?? null)) throw new PlatformError('NOT_FOUND')
      refs.push(
        ...('plan' in revision
          ? this.references(input.scope, revision.plan.evidence)
          : this.references(
              input.scope,
              revision.consumption.events.flatMap((x) => x.evidence),
            )),
      )
    }
    if (input.fields && 'contractRevision' in input.fields) {
      const contract = required(
        await tx.commercialContracts.getRevision(
          input.scope,
          input.fields.contractRevision.revisionId,
        ),
      )
      refs.push(...this.references(input.scope, contract.evidence))
    }
    await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: kind === 'capital' ? 'resource.manage' : 'commercial_contract.manage',
      references: refs,
    })
  }
}
