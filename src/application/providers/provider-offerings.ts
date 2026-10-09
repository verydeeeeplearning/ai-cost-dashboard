import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import {
  assertProviderOfferingFields,
  assertProviderPriceFields,
  assertProviderEvidenceLink,
  providerPriceSubtotal,
  type ProviderEvidenceLink,
  type ProviderEvidenceRole,
  type ProviderEvidenceBindingManifest,
  type ProviderFrozenInput,
} from '@/domain/providers/provider-offering'
import {
  assertProviderApplicationFields,
  providerRating,
  type ProviderApplicationRevision,
} from '@/domain/providers/provider-evidence-applicability'
import type {
  ProviderOfferingReadPorts,
  ProviderOfferingWritePorts,
  ProviderOfferingUnitOfWork,
} from './ports/provider-offering-repository'
import type {
  ProviderOfferingCreate,
  ProviderOfferingRevise,
  ProviderPriceRecord,
  ProviderApplicationRecord,
  ProviderFreezeInput,
  ProviderOfferingView,
  ProviderFrozenInputView,
  ProviderOfferingPriceHistory,
} from './dtos/provider-offerings'
export interface ProviderAuditEvent {
  readonly organizationId: string
  readonly action:
    | 'provider.offering.created'
    | 'provider.offering.revised'
    | 'provider.price.recorded'
    | 'provider.applicability.recorded'
    | 'provider.input.frozen'
  readonly offeringId: string
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string
  readonly details: {
    readonly dataMode: 'demo' | 'customer'
    readonly channel: 'none' | 'public_assessment' | 'technical_measurement'
    readonly syntheticDependency: boolean
    readonly reasonCode: string
  }
}
export interface ProviderOfferingDependencies {
  readonly unitOfWork: ProviderOfferingUnitOfWork
  readonly hasher: Hasher
  readonly writerEnabled: boolean
  readonly recordProviderAudit: (
    tx: ProviderOfferingWritePorts,
    context: RequestContext,
    event: ProviderAuditEvent,
  ) => Promise<void>
}
export function providerPayload<T extends EnterpriseRevision>(value: T): Omit<T, 'payloadHash'> {
  const { payloadHash: _hash, ...payload } = value
  void _hash
  return payload
}
/** 공통 E02가 provider_offering target을 등록한 뒤 실제 reader에 연결합니다. */
export async function readProviderBinding(
  tx: Pick<ProviderOfferingReadPorts, 'evidence'>,
  context: RequestContext,
  scope: EnterpriseScope,
  offeringId: string,
  offeringRevisionId: string,
  link: ProviderEvidenceLink,
  role: ProviderEvidenceRole,
  purpose: 'read' | 'process',
) {
  assertProviderEvidenceLink(link)
  if (link.context.scope === 'organization') assertSameEnterpriseScope(scope, link.context)
  const fixed = await tx.evidence.readFixedEvidenceBinding(
    { scope: 'organization', ...scope },
    link.evidenceRevisionId,
    link.applicabilityRevisionId,
    offeringRevisionId,
  )
  if (!fixed) throw new PlatformError('NOT_FOUND')
  const targetType: string = fixed.applicability.target.type
  if (
    targetType !== 'provider_offering' ||
    !('entityId' in fixed.applicability.target) ||
    fixed.applicability.target.entityId !== offeringId ||
    fixed.applicability.target.revisionId !== offeringRevisionId ||
    fixed.applicability.context.scope !== 'organization'
  )
    throw new PlatformError('NOT_FOUND')
  assertSameEnterpriseScope(scope, fixed.applicability.context)
  if (
    enterpriseEvidenceScopeKey(fixed.source.context) !== enterpriseEvidenceScopeKey(link.context) ||
    fixed.evidence.id !== link.evidenceRevisionId ||
    fixed.applicability.id !== link.applicabilityRevisionId ||
    fixed.source.id !== fixed.evidence.sourceRevisionId ||
    fixed.capture.id !== fixed.evidence.captureRevisionId ||
    fixed.capture.rightsRevisionId !== fixed.rights.id ||
    fixed.evidence.rightsRevisionId !== fixed.rights.id ||
    fixed.capture.sourceRevisionId !== fixed.source.id ||
    fixed.rights.sourceRevisionId !== fixed.source.id ||
    fixed.rights.sourceKind !== fixed.source.sourceKind ||
    fixed.evidence.provenance.sourceKind !== fixed.source.sourceKind ||
    fixed.applicability.evidenceRevisionId !== fixed.evidence.id ||
    enterpriseEvidenceScopeKey(fixed.applicability.evidenceContext) !==
      enterpriseEvidenceScopeKey(link.context)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const kinds =
    role === 'price'
      ? ['official_price', 'commercial_contract', 'user_assumption', 'synthetic_fixture']
      : role === 'public_assessment'
        ? ['editorial_assessment', 'public_statistics', 'synthetic_fixture']
        : ['public_benchmark', 'telemetry', 'synthetic_fixture']
  if (!kinds.includes(fixed.source.sourceKind)) throw new PlatformError('VALIDATION_FAILED')
  const control = await tx.evidence.getSourceControl(fixed.source.context, fixed.source.id)
  if (
    !control ||
    control.state === 'access_restricted' ||
    (purpose === 'process' && control.state !== 'available')
  )
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  const current = await tx.evidence.requireCurrentRights(
    fixed.source.context,
    fixed.source.id,
    purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report'],
    context.now.toISOString(),
  )
  if (
    current.sourceRevisionId !== fixed.source.id ||
    current.sourceKind !== fixed.source.sourceKind
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const ref = (id: string, hash: string) => ({ id, hash })
  const manifest: ProviderEvidenceBindingManifest = {
    ...link,
    role,
    source: ref(fixed.source.id, fixed.source.payloadHash),
    capture: {
      ...ref(fixed.capture.id, fixed.capture.payloadHash),
      mode: fixed.capture.capture.mode,
      rawBytesHash: fixed.capture.capture.rawBytesHash,
    },
    captureRights: ref(fixed.rights.id, fixed.rights.payloadHash),
    processingRights: ref(current.id, current.payloadHash),
    evidence: ref(fixed.evidence.id, fixed.evidence.payloadHash),
    applicability: ref(fixed.applicability.id, fixed.applicability.payloadHash),
    syntheticDependency: fixed.evidence.provenance.syntheticDependency,
  }
  const dataReference: EnterpriseDataReference =
    fixed.source.context.scope === 'public'
      ? { kind: 'public' }
      : {
          kind: 'organization',
          organizationId: scope.organizationId,
          dataKind:
            fixed.source.sourceKind === 'commercial_contract'
              ? 'commercial_contract'
              : fixed.source.sourceKind === 'telemetry'
                ? 'measurement'
                : 'organization_reference',
        }
  return {
    manifest,
    status: fixed.applicability.status,
    reviewedAs: fixed.applicability.reviewedAs,
    sourceKind: fixed.source.sourceKind,
    dataReference,
  }
}
export class ProviderOfferings {
  constructor(private readonly deps: ProviderOfferingDependencies) {}
  private async uuid(
    context: RequestContext,
    input: { scope: EnterpriseScope; logicalCommandId: string },
    field: string,
  ) {
    const h = await this.deps.hasher.sha256Hex(
      canonicalJson({
        actor: context.actor.kind === 'user' ? context.actor.userId : null,
        scope: input.scope,
        key: input.logicalCommandId,
        field,
      }),
    )
    return (
      h.slice(0, 8) +
      '-' +
      h.slice(8, 12) +
      '-8' +
      h.slice(13, 16) +
      '-8' +
      h.slice(17, 20) +
      '-' +
      h.slice(20, 32)
    )
  }
  private async revision<T extends object>(
    context: RequestContext,
    input: { scope: EnterpriseScope; logicalCommandId: string },
    fields: T,
    field: string,
    entityId: string,
    parent: EnterpriseRevision | null,
  ) {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const value = {
      ...fields,
      ...input.scope,
      id: await this.uuid(context, input, field),
      entityId,
      revisionNo: (parent?.revisionNo ?? 0) + 1,
      parentRevisionId: parent?.id ?? null,
      schemaVersion: 1,
      createdBy: context.actor.userId,
      createdAt: context.now.toISOString(),
    }
    return { ...value, payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(value)) }
  }
  private async write<T>(
    context: RequestContext,
    scope: EnterpriseScope,
    tx: ProviderOfferingWritePorts | undefined,
    work: (p: ProviderOfferingWritePorts) => Promise<T>,
  ) {
    if (!this.deps.writerEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    assertEnterpriseScope(scope)
    const run = async (p: ProviderOfferingWritePorts) => {
      await p.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.write',
      })
      return work(p)
    }
    return tx ? run(tx) : this.deps.unitOfWork.writeSnapshot(run)
  }
  private async offering(
    p: ProviderOfferingReadPorts,
    scope: EnterpriseScope,
    id: string,
    revisionId: string,
  ) {
    assertEnterpriseUuid(id)
    assertEnterpriseUuid(revisionId)
    const offering = await p.providerOfferings.getOffering(scope, id),
      revision = await p.providerOfferings.getRevision(scope, revisionId)
    if (!offering || !revision || revision.entityId !== id) throw new PlatformError('NOT_FOUND')
    assertSameEnterpriseScope(scope, revision)
    return { offering, revision }
  }
  private audit(
    p: ProviderOfferingWritePorts,
    ctx: RequestContext,
    scope: EnterpriseScope,
    offeringId: string,
    action: ProviderAuditEvent['action'],
    revision: EnterpriseRevision,
    before: string | null,
    synthetic: boolean,
    channel: ProviderAuditEvent['details']['channel'] = 'none',
  ) {
    return this.deps.recordProviderAudit(p, ctx, {
      organizationId: scope.organizationId,
      action,
      offeringId,
      beforeRevisionId: before,
      afterRevisionId: revision.id,
      details: {
        dataMode: scope.dataMode,
        channel,
        syntheticDependency: synthetic,
        reasonCode: 'FIXED_PROVIDER_INPUT',
      },
    })
  }
  async create(
    ctx: RequestContext,
    input: ProviderOfferingCreate,
    tx?: ProviderOfferingWritePorts,
  ) {
    return this.write(ctx, input.scope, tx, async (p) => {
      assertProviderOfferingFields(input.fields)
      const id = await this.uuid(ctx, input, 'offering'),
        revision = await this.revision(ctx, input, input.fields, 'offering.revision', id, null)
      if (await p.providerOfferings.getOffering(input.scope, id))
        throw new PlatformError('REVISION_CONFLICT')
      const offering = {
        ...input.scope,
        id,
        currentRevisionId: revision.id,
        generation: 1,
        createdAt: revision.createdAt,
        createdBy: revision.createdBy,
      }
      await p.providerOfferings.insertOffering(offering, revision)
      await this.audit(
        p,
        ctx,
        input.scope,
        id,
        'provider.offering.created',
        revision,
        null,
        revision.provenance.syntheticDependency,
      )
      return { offering, revision }
    })
  }
  async revise(
    ctx: RequestContext,
    input: ProviderOfferingRevise,
    tx?: ProviderOfferingWritePorts,
  ) {
    return this.write(ctx, input.scope, tx, async (p) => {
      assertProviderOfferingFields(input.fields)
      const old = await this.offering(p, input.scope, input.offeringId, input.expectedRevisionId)
      if (
        old.offering.currentRevisionId !== input.expectedRevisionId ||
        old.offering.generation !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      const revision = await this.revision(
        ctx,
        input,
        input.fields,
        'offering.revision',
        input.offeringId,
        old.revision,
      )
      if (
        !(await p.providerOfferings.appendRevision(
          revision,
          input.expectedRevisionId,
          input.expectedGeneration,
        ))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        p,
        ctx,
        input.scope,
        input.offeringId,
        'provider.offering.revised',
        revision,
        old.revision.id,
        revision.provenance.syntheticDependency,
      )
      return revision
    })
  }
  async recordPrice(
    ctx: RequestContext,
    input: ProviderPriceRecord,
    tx?: ProviderOfferingWritePorts,
  ) {
    return this.write(ctx, input.scope, tx, async (p) => {
      assertProviderPriceFields(input.fields)
      await this.offering(p, input.scope, input.offeringId, input.offeringRevisionId)
      const old = input.previousPriceRevisionId
        ? await p.providerOfferings.getPrice(input.scope, input.previousPriceRevisionId)
        : null
      if (input.previousPriceRevisionId && (!old || old.offeringId !== input.offeringId))
        throw new PlatformError('NOT_FOUND')
      const proof = await readProviderBinding(
        p,
        ctx,
        input.scope,
        input.offeringId,
        input.offeringRevisionId,
        input.fields.evidence,
        'price',
        'process',
      )
      if (
        ['unknown', 'not_applicable'].includes(proof.status) ||
        (input.fields.priceBasis === 'public_reference' &&
          (proof.sourceKind !== 'official_price' || proof.manifest.context.scope !== 'public')) ||
        (input.fields.priceBasis === 'reviewed_quote' &&
          (proof.sourceKind !== 'commercial_contract' ||
            proof.manifest.context.scope !== 'organization' ||
            proof.reviewedAs !== 'executed_customer_contract' ||
            proof.status !== 'exact')) ||
        (input.fields.priceBasis === 'hypothesis' &&
          !['user_assumption', 'synthetic_fixture'].includes(proof.sourceKind))
      )
        throw new PlatformError('VALIDATION_FAILED')
      await p.currentAccess.requireWriteAccess({
        actor: ctx.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references: [proof.dataReference],
      })
      const revision = await this.revision(
        ctx,
        input,
        {
          ...input.fields,
          offeringId: input.offeringId,
          offeringRevisionId: input.offeringRevisionId,
          binding: proof.manifest,
        },
        'price.revision',
        old?.entityId ?? (await this.uuid(ctx, input, 'price')),
        old,
      )
      await p.providerOfferings.insertPrice(revision)
      await this.audit(
        p,
        ctx,
        input.scope,
        input.offeringId,
        'provider.price.recorded',
        revision,
        old?.id ?? null,
        proof.manifest.syntheticDependency,
      )
      return revision
    })
  }
  async recordApplication(
    ctx: RequestContext,
    input: ProviderApplicationRecord,
    tx?: ProviderOfferingWritePorts,
  ) {
    return this.write(ctx, input.scope, tx, async (p) => {
      assertProviderApplicationFields(input.fields)
      await this.offering(p, input.scope, input.offeringId, input.offeringRevisionId)
      const head = await p.providerOfferings.getApplicationHead(
        input.scope,
        input.offeringRevisionId,
        input.fields.channel,
      )
      if (
        (head?.currentRevisionId ?? null) !== input.expectedRevisionId ||
        (head?.generation ?? 0) !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      const old = head
        ? await p.providerOfferings.getApplication(input.scope, head.currentRevisionId)
        : null
      if (
        head &&
        (!old ||
          old.entityId !== head.entityId ||
          old.channel !== input.fields.channel ||
          old.offeringId !== input.offeringId ||
          old.offeringRevisionId !== input.offeringRevisionId)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const proof = input.fields.evidence
        ? await readProviderBinding(
            p,
            ctx,
            input.scope,
            input.offeringId,
            input.offeringRevisionId,
            input.fields.evidence,
            input.fields.channel,
            'process',
          )
        : null
      if (proof && proof.status !== input.fields.status)
        throw new PlatformError('VALIDATION_FAILED')
      if (proof)
        await p.currentAccess.requireWriteAccess({
          actor: ctx.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
          references: [proof.dataReference],
        })
      const revision = await this.revision(
        ctx,
        input,
        {
          ...input.fields,
          offeringId: input.offeringId,
          offeringRevisionId: input.offeringRevisionId,
          binding: proof?.manifest ?? null,
        },
        'application.revision',
        head?.entityId ?? (await this.uuid(ctx, input, 'application.' + input.fields.channel)),
        old,
      )
      if (
        !(await p.providerOfferings.appendApplication(
          revision,
          input.expectedRevisionId,
          input.expectedGeneration,
        ))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        p,
        ctx,
        input.scope,
        input.offeringId,
        'provider.applicability.recorded',
        revision,
        old?.id ?? null,
        proof?.manifest.syntheticDependency ?? false,
        input.fields.channel,
      )
      return revision
    })
  }
  private async fixed(
    p: ProviderOfferingReadPorts,
    ctx: RequestContext,
    input: ProviderFreezeInput,
    purpose: 'read' | 'process',
  ) {
    const offering = await this.offering(
        p,
        input.scope,
        input.offeringId,
        input.offeringRevisionId,
      ),
      price = await p.providerOfferings.getPrice(input.scope, input.priceRevisionId)
    if (
      !price ||
      price.offeringId !== input.offeringId ||
      price.offeringRevisionId !== input.offeringRevisionId
    )
      throw new PlatformError('NOT_FOUND')
    const apps: (ProviderApplicationRevision | null)[] = []
    for (const [id, channel] of [
      [input.publicAssessmentRevisionId, 'public_assessment'],
      [input.technicalMeasurementRevisionId, 'technical_measurement'],
    ] as const) {
      const app = id ? await p.providerOfferings.getApplication(input.scope, id) : null
      if (
        id &&
        (!app ||
          app.offeringId !== input.offeringId ||
          app.offeringRevisionId !== input.offeringRevisionId ||
          app.channel !== channel)
      )
        throw new PlatformError('NOT_FOUND')
      apps.push(app)
    }
    const proofs = [
      await readProviderBinding(
        p,
        ctx,
        input.scope,
        input.offeringId,
        input.offeringRevisionId,
        price.evidence,
        'price',
        purpose,
      ),
    ]
    for (const app of apps)
      if (app?.evidence)
        proofs.push(
          await readProviderBinding(
            p,
            ctx,
            input.scope,
            input.offeringId,
            input.offeringRevisionId,
            app.evidence,
            app.channel,
            purpose,
          ),
        )
    await p.currentAccess.requireReadAccess({
      actor: ctx.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
      references: proofs.map((x) => x.dataReference),
    })
    return {
      ...offering,
      price,
      publicAssessment: apps[0]!,
      technicalMeasurement: apps[1]!,
      proofs,
    }
  }
  private frozenView(input: ProviderFrozenInput): ProviderFrozenInputView {
    return {
      input,
      approvalTarget: {
        type: 'provider_offering',
        offeringId: input.offeringId,
        offeringRevisionId: input.offeringRevisionId,
        priceRevisionId: input.inputManifest.price.id,
        frozenInputId: input.id,
        frozenInputHash: input.payloadHash,
      },
    }
  }
  async freeze(
    ctx: RequestContext,
    input: ProviderFreezeInput,
    tx?: ProviderOfferingWritePorts,
  ): Promise<ProviderFrozenInputView> {
    return this.write(ctx, input.scope, tx, async (p) => {
      const fixed = await this.fixed(p, ctx, input, 'process'),
        ref = (r: EnterpriseRevision | null) => (r ? { id: r.id, hash: r.payloadHash } : null)
      const inputManifest = {
        offering: ref(fixed.revision)!,
        price: ref(fixed.price)!,
        publicAssessment: ref(fixed.publicAssessment),
        technicalMeasurement: ref(fixed.technicalMeasurement),
        evidenceBindings: fixed.proofs.map((x) => x.manifest),
      }
      const value = await this.revision(
        ctx,
        input,
        {
          offeringId: input.offeringId,
          offeringRevisionId: input.offeringRevisionId,
          purpose: input.purpose,
          quantity: input.quantity,
          unit: fixed.price.unitPrice.unit,
          priceSubtotal: {
            amount: providerPriceSubtotal(fixed.price.unitPrice.amount, input.quantity),
            currency: fixed.price.unitPrice.currency,
          },
          inputManifest,
          inputManifestHash: await this.deps.hasher.sha256Hex(canonicalJson(inputManifest)),
          syntheticDependency:
            fixed.revision.provenance.syntheticDependency ||
            inputManifest.evidenceBindings.some((b) => b.syntheticDependency),
        },
        'frozen-input',
        await this.uuid(ctx, input, 'frozen-input.entity'),
        null,
      )
      await p.currentAccess.requireWriteAccess({
        actor: ctx.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references: fixed.proofs.map((proof) => proof.dataReference),
      })
      await p.providerOfferings.insertFrozenInput(value)
      await this.audit(
        p,
        ctx,
        input.scope,
        input.offeringId,
        'provider.input.frozen',
        value,
        null,
        value.syntheticDependency,
      )
      return this.frozenView(value)
    })
  }
  async read(
    ctx: RequestContext,
    scope: EnterpriseScope,
    id: string,
    revisionId?: string,
  ): Promise<ProviderOfferingView> {
    const load = async (p: ProviderOfferingReadPorts) => {
      await p.currentAccess.requireReadAccess({
        actor: ctx.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const offering = await p.providerOfferings.getOffering(scope, id)
      if (!offering) throw new PlatformError('NOT_FOUND')
      const value = await this.offering(p, scope, id, revisionId ?? offering.currentRevisionId),
        apps: (ProviderApplicationRevision | null)[] = []
      for (const channel of ['public_assessment', 'technical_measurement'] as const) {
        const head = await p.providerOfferings.getApplicationHead(
            scope,
            value.revision.id,
            channel,
          ),
          app = head
            ? await p.providerOfferings.getApplication(scope, head.currentRevisionId)
            : null
        if (
          head &&
          (!app ||
            app.channel !== channel ||
            app.offeringId !== id ||
            app.offeringRevisionId !== value.revision.id)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (app?.evidence) {
          const proof = await readProviderBinding(
            p,
            ctx,
            scope,
            id,
            value.revision.id,
            app.evidence,
            channel,
            'read',
          )
          await p.currentAccess.requireReadAccess({
            actor: ctx.actor,
            organizationId: scope.organizationId,
            action: 'enterprise.read',
            references: [proof.dataReference],
          })
        }
        apps.push(app)
      }
      return {
        ...value,
        publicAssessment: apps[0]!,
        technicalMeasurement: apps[1]!,
        rating: providerRating(apps[0]!),
      }
    }
    await this.deps.unitOfWork.readSnapshot(load)
    return this.deps.unitOfWork.readSnapshot(load)
  }
  async prices(
    ctx: RequestContext,
    scope: EnterpriseScope,
    id: string,
    revisionId: string,
  ): Promise<ProviderOfferingPriceHistory> {
    const load = async (p: ProviderOfferingReadPorts) => {
      await p.currentAccess.requireReadAccess({
        actor: ctx.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const value = await this.offering(p, scope, id, revisionId)
      const prices = await p.providerOfferings.listPrices(scope, revisionId)
      for (const price of prices) {
        if (price.offeringId !== id || price.offeringRevisionId !== revisionId)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const proof = await readProviderBinding(
          p,
          ctx,
          scope,
          id,
          revisionId,
          price.evidence,
          'price',
          'read',
        )
        const core = (b: ProviderEvidenceBindingManifest) => {
          const { processingRights: _rights, ...rest } = b
          void _rights
          return rest
        }
        if (canonicalJson(core(proof.manifest)) !== canonicalJson(core(price.binding)))
          throw new PlatformError('INTEGRITY_VIOLATION')
        await p.currentAccess.requireReadAccess({
          actor: ctx.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.read',
          references: [proof.dataReference],
        })
      }
      return { offering: { entityId: id, revisionId, hash: value.revision.payloadHash }, prices }
    }
    await this.deps.unitOfWork.readSnapshot(load)
    return this.deps.unitOfWork.readSnapshot(load)
  }
  async readFrozen(ctx: RequestContext, scope: EnterpriseScope, id: string, inputId: string) {
    const load = async (p: ProviderOfferingReadPorts) => {
      await p.currentAccess.requireReadAccess({
        actor: ctx.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const value = await p.providerOfferings.getFrozenInput(scope, inputId)
      if (!value || value.offeringId !== id) throw new PlatformError('NOT_FOUND')
      const fixed = await this.fixed(
        p,
        ctx,
        {
          scope,
          offeringId: id,
          offeringRevisionId: value.offeringRevisionId,
          priceRevisionId: value.inputManifest.price.id,
          publicAssessmentRevisionId: value.inputManifest.publicAssessment?.id ?? null,
          technicalMeasurementRevisionId: value.inputManifest.technicalMeasurement?.id ?? null,
          quantity: value.quantity,
          purpose: value.purpose,
          logicalCommandId: 'read',
        },
        'read',
      )
      if (
        fixed.revision.payloadHash !== value.inputManifest.offering.hash ||
        fixed.price.payloadHash !== value.inputManifest.price.hash ||
        (fixed.publicAssessment?.payloadHash ?? null) !==
          (value.inputManifest.publicAssessment?.hash ?? null) ||
        (fixed.technicalMeasurement?.payloadHash ?? null) !==
          (value.inputManifest.technicalMeasurement?.hash ?? null) ||
        providerPriceSubtotal(fixed.price.unitPrice.amount, value.quantity) !==
          value.priceSubtotal.amount ||
        fixed.price.unitPrice.currency !== value.priceSubtotal.currency ||
        fixed.price.unitPrice.unit !== value.unit ||
        (await this.deps.hasher.sha256Hex(canonicalJson(value.inputManifest))) !==
          value.inputManifestHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        value.inputManifest.evidenceBindings.length !== fixed.proofs.length ||
        (await this.deps.hasher.sha256Hex(canonicalJson(providerPayload(value)))) !==
          value.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const proof of fixed.proofs) {
        const old = value.inputManifest.evidenceBindings.filter(
          (b) => b.role === proof.manifest.role,
        )
        const core = (b: ProviderEvidenceBindingManifest) => {
          const { processingRights: _rights, ...rest } = b
          void _rights
          return rest
        }
        if (
          old.length !== 1 ||
          canonicalJson(core(old[0]!)) !== canonicalJson(core(proof.manifest))
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const rights = await p.evidence.getRightsRevision(
          old[0]!.context,
          old[0]!.processingRights.id,
        )
        if (
          !rights ||
          rights.payloadHash !== old[0]!.processingRights.hash ||
          rights.sourceRevisionId !== old[0]!.source.id
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return this.frozenView(value)
    }
    await this.deps.unitOfWork.readSnapshot(load)
    return this.deps.unitOfWork.readSnapshot(load)
  }
  async list(ctx: RequestContext, scope: EnterpriseScope, limit: number) {
    return this.deps.unitOfWork.readSnapshot(async (p) => {
      await p.currentAccess.requireReadAccess({
        actor: ctx.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      return p.providerOfferings.list(scope, limit)
    })
  }
  async authorizeReplay(
    ctx: RequestContext,
    scope: EnterpriseScope,
    id: string | null,
    revisionId: string | null,
    links: readonly { link: ProviderEvidenceLink; role: ProviderEvidenceRole }[],
    tx: ProviderOfferingWritePorts,
  ) {
    if (!this.deps.writerEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.currentAccess.requireWriteAccess({
      actor: ctx.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
    if (id && revisionId) await this.offering(tx, scope, id, revisionId)
    for (const { link, role } of links)
      if (id && revisionId) {
        const proof = await readProviderBinding(
          tx,
          ctx,
          scope,
          id,
          revisionId,
          link,
          role,
          'process',
        )
        await tx.currentAccess.requireWriteAccess({
          actor: ctx.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.write',
          references: [proof.dataReference],
        })
      }
  }
}
