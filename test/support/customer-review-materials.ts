import { createHash, randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import {
  ReviseCustomerReviewMaterials,
  EvaluateCustomerReviewMaterials,
} from '@/application/enterprise/use-cases/revise-customer-review-materials'
import type {
  CustomerReviewMaterialAuditEvent,
  CustomerReviewMaterialReadPorts,
  CustomerReviewMaterialWritePorts,
  CustomerReviewMaterialUnitOfWork,
} from '@/application/enterprise/ports/customer-review-material-unit-of-work'
import type { CustomerReviewMaterialCommand } from '@/application/enterprise/ports/customer-review-material-repository'
import type { EnterpriseCurrentAccessRequest } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseEvidenceFixtureId } from '@/application/enterprise/evidence-demo-fixtures'
import {
  CUSTOMER_REVIEW_FIELD_PROOFS,
  type CustomerReviewProvidedField,
  type CustomerReviewMaterialKind,
  type CustomerReviewMaterialRevision,
  type CustomerReviewMaterialHead,
  type CustomerReviewEvaluationLink,
  type CustomerReviewEvaluationRun,
  type ResolvedCustomerReviewMaterial,
} from '@/domain/enterprise/customer-review-materials'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { customerReviewFixture } from './customer-review-clone'
export const reviewMaterialsHash = (value: string) =>
  createHash('sha256').update(value).digest('hex')
const clone = <T>(value: T): T => structuredClone(value)
/** 실제 DB/typed reader/engine 연결을 대신하지 않는 통제된 메모리 port 시험이다. */
export async function customerReviewMaterialsFixture(
  fixtureId: EnterpriseEvidenceFixtureId = 'OPS-MONTH',
  publicReference = false,
) {
  const base = customerReviewFixture()
  const initial = await new CreateEnterpriseCustomerReview(base.ids, {
    unitOfWork: base.dependencies.unitOfWork,
    hasher: base.dependencies.hasher,
  }).execute(base.context, {
    scope: base.scope,
    fixtureId,
    logicalCommandId: randomUUID(),
    publicReferences: publicReference ? base.publicReferences : [],
  })
  const serviceId = randomUUID(),
    period = {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-11-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    }
  const state = {
    revisions: [] as CustomerReviewMaterialRevision[],
    head: { revisionId: null, generation: 0 } as CustomerReviewMaterialHead,
    links: [] as CustomerReviewEvaluationLink[],
    runs: [] as CustomerReviewEvaluationRun[],
    commands: [] as CustomerReviewMaterialCommand[],
    audit: [] as CustomerReviewMaterialAuditEvent[],
    materials: [] as ResolvedCustomerReviewMaterial[],
    reads: true,
    writes: true,
    readRights: true,
    processRights: true,
    internalReportRights: true,
    sourceActive: true,
    publicAllowed: true,
    auditFails: false,
    insertFails: false,
    commandFails: false,
    casFails: false,
    engineFails: false,
    engineDoesNotStore: false,
    revokeAfterCommit: false,
    revokeAfterSnapshot: false,
    postCommitProcessRevoke: false,
    ids: 0,
    freezeCalls: 0,
    processCalls: 0,
    readCalls: 0,
    requests: [] as EnterpriseCurrentAccessRequest[],
    resolverTransform: null as
      ((value: ResolvedCustomerReviewMaterial) => ResolvedCustomerReviewMaterial) | null,
    runTransform: null as
      ((value: CustomerReviewEvaluationRun) => CustomerReviewEvaluationRun) | null,
    returnIds: [] as string[],
  }
  const sameScope = (s: EnterpriseScope) =>
    s.organizationId === base.scope.organizationId && s.dataMode === 'customer'
  const access = async (request: EnterpriseCurrentAccessRequest, write: boolean) => {
    state.requests.push(clone(request))
    if (request.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    if (
      request.actor.userId !== base.context.actor.userId ||
      request.organizationId !== base.scope.organizationId
    )
      throw new PlatformError('NOT_FOUND')
    if (!state.reads || ((write || request.action === 'enterprise.write') && !state.writes))
      throw new PlatformError('FORBIDDEN')
    return clone(base.context.actor)
  }
  const hasher = { sha256Hex: async (value: string) => reviewMaterialsHash(value) }
  const dependencies = {
    hasher,
    ids: {
      next: () => {
        state.ids++
        return state.returnIds.shift() ?? randomUUID()
      },
    },
    unitOfWork: null as unknown as CustomerReviewMaterialUnitOfWork,
  }
  const material = (
    fields: readonly CustomerReviewProvidedField[],
    kind: CustomerReviewMaterialKind = 'measurement_dataset',
    synthetic = true,
  ): ResolvedCustomerReviewMaterial => {
    const revisionId = randomUUID(),
      payloadHash = reviewMaterialsHash(revisionId)
    const value: ResolvedCustomerReviewMaterial = {
      ...base.scope,
      reference: { kind, revisionId, payloadHash },
      schemaVersion: 1,
      nativeSchemaVersion: 1,
      serviceId,
      period: clone(period),
      providedFields: fields.map((field) => ({
        field,
        semantic: CUSTOMER_REVIEW_FIELD_PROOFS[field].semantic,
        path: CUSTOMER_REVIEW_FIELD_PROOFS[field].path,
        valueHash: reviewMaterialsHash(field),
        lineageRevisionIds: [revisionId],
      })),
      unavailableReason: fields.length ? null : 'SEMANTIC_NOT_PROVIDED',
      syntheticDependency: synthetic,
      lineage: [{ ...base.scope, revisionId, payloadHash, syntheticDependency: synthetic }],
      fixedSources: [
        {
          reference: {
            ...base.scope,
            scope: 'organization',
            dataType: synthetic
              ? 'synthetic_fixture'
              : kind === 'commercial_contract'
                ? 'commercial_contract'
                : 'telemetry',
            revisionId: randomUUID(),
            applicabilityRevisionId: randomUUID(),
          },
          rightsRevisionId: randomUUID(),
        },
      ],
    }
    state.materials.push(clone(value))
    return value
  }
  const materialResolver = {
    requireService: async (_c: unknown, target: EnterpriseScope & { serviceId: string }) => {
      if (!sameScope(target) || target.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
    },
    resolve: async (
      _c: unknown,
      target: EnterpriseScope & { serviceId: string },
      reference: { revisionId: string },
    ) => {
      if (!sameScope(target) || target.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
      const value = state.materials.find((m) => m.reference.revisionId === reference.revisionId)
      if (!value) throw new PlatformError('NOT_FOUND')
      return state.resolverTransform ? state.resolverTransform(clone(value)) : clone(value)
    },
    requireCurrentUse: async (
      _c: unknown,
      _target: unknown,
      value: ResolvedCustomerReviewMaterial,
      purpose: 'read' | 'process',
    ) => {
      if (purpose === 'process') state.processCalls++
      else state.readCalls++
      if (
        !state.readRights ||
        !state.sourceActive ||
        (purpose === 'process' && (!state.processRights || !state.internalReportRights))
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      const fixed = state.materials.find(
        (row) => row.reference.revisionId === value.reference.revisionId,
      )
      if (!fixed || canonicalJson(fixed) !== canonicalJson(value))
        throw new PlatformError('INTEGRITY_VIOLATION')
    },
  }
  const ports = (
    data: Pick<typeof state, 'revisions' | 'head' | 'links' | 'runs' | 'commands' | 'audit'>,
  ): CustomerReviewMaterialWritePorts => ({
    currentAccess: {
      requireReadAccess: (r) => access(r, false),
      requireWriteAccess: (r) => access(r, true),
    },
    customerReviews: {
      getById: async (scope, id) =>
        sameScope(scope) && id.toLowerCase() === initial.id.toLowerCase()
          ? clone(base.state.creations[0]!.review)
          : null,
    },
    publicReferences: {
      requireLinkAccess: async (request) => {
        if (!state.publicAllowed) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
        if (
          !initial.publicReferences.some(
            (r) => canonicalJson(r) === canonicalJson(request.reference),
          )
        )
          throw new PlatformError('NOT_FOUND')
      },
    },
    materialResolver,
    reviewMaterials: {
      lockCommand: async () => {},
      lockHead: async () => {},
      findCommand: async (scope, actor, id) =>
        clone(
          data.commands.find(
            (r) => sameScope(scope) && r.actorUserId === actor && r.logicalCommandId === id,
          ) ?? null,
        ),
      insertCommand: async (row) => {
        if (state.commandFails) throw new Error('mock command failure')
        data.commands.push(clone(row))
      },
      getHead: async (scope, reviewId) => {
        if (!sameScope(scope) || reviewId !== initial.id) throw new PlatformError('NOT_FOUND')
        return clone(data.head)
      },
      getRevision: async (scope, id) =>
        clone(data.revisions.find((r) => sameScope(scope) && r.id === id.toLowerCase()) ?? null),
      insertRevision: async (row) => {
        if (state.insertFails) throw new Error('mock insert failure')
        data.revisions.push(clone(row))
      },
      compareAndSwapHead: async (_scope, _review, expected, next) => {
        if (state.casFails || canonicalJson(expected) !== canonicalJson(data.head)) return false
        data.head = clone(next)
        return true
      },
      getEvaluationLink: async (scope, id) =>
        clone(data.links.find((r) => sameScope(scope) && r.id === id.toLowerCase()) ?? null),
      insertEvaluationLink: async (row) => {
        if (state.insertFails) throw new Error('mock insert failure')
        data.links.push(clone(row))
      },
    },
    evaluationDispatcher: {
      readFixed: async (_c, scope, id) =>
        clone(data.runs.find((r) => sameScope(scope) && r.runId === id.toLowerCase()) ?? null),
      freeze: async (_c, request) => {
        state.freezeCalls++
        if (state.engineFails) throw new PlatformError('RUN_FAILED')
        const m = request.material,
          isTca = request.evaluationKind === 'tca'
        const value: CustomerReviewEvaluationRun = {
          ...base.scope,
          runId: request.runId,
          evaluationKind: request.evaluationKind,
          format: isTca ? 'ai-cost-dashboard/result' : 'ai-cost-dashboard/economic-evaluation',
          version: isTca ? 3 : 1,
          engineVersion: isTca ? 'tca-1.0.0' : 'enterprise-economic-1.0.0',
          serviceId: m.serviceId,
          period: clone(m.period),
          inputHash: reviewMaterialsHash('mock-input:' + m.payloadHash),
          resultHash: reviewMaterialsHash('mock-result:' + m.payloadHash),
          materialRevisionId: m.id,
          materialManifestHash: m.payloadHash,
          missingFields: [...m.missingFields],
          remainingSyntheticDependencies: [...m.remainingSyntheticDependencies],
          syntheticDependency: m.syntheticDependency,
          resultState: m.completeness,
          nextInput: [...m.missingFields],
        }
        const result = state.runTransform ? state.runTransform(value) : value
        if (!state.engineDoesNotStore) data.runs.push(clone(result))
        return clone(result)
      },
    },
    materialAudit: {
      append: async (event) => {
        if (state.auditFails) throw new Error('mock audit failure')
        data.audit.push(clone(event))
      },
    },
  })
  let tail = Promise.resolve()
  const unitOfWork: CustomerReviewMaterialUnitOfWork = {
    async run<T>(work: (p: CustomerReviewMaterialWritePorts) => Promise<T>): Promise<T> {
      const previous = tail
      let release!: () => void
      tail = new Promise<void>((resolve) => {
        release = resolve
      })
      await previous
      const data = clone({
        revisions: state.revisions,
        head: state.head,
        links: state.links,
        runs: state.runs,
        commands: state.commands,
        audit: state.audit,
      })
      const p = ports(data)
      try {
        const value = await work(p)
        Object.assign(state, data)
        if (state.revokeAfterCommit) state.reads = false
        if (state.postCommitProcessRevoke) state.processRights = false
        return value
      } finally {
        release()
      }
    },
    async readSnapshot<T>(work: (p: CustomerReviewMaterialReadPorts) => Promise<T>): Promise<T> {
      const data = clone({
        revisions: state.revisions,
        head: state.head,
        links: state.links,
        runs: state.runs,
        commands: state.commands,
        audit: state.audit,
      })
      const value = await work(ports(data))
      if (state.revokeAfterSnapshot) state.reads = false
      return value
    },
  }
  dependencies.unitOfWork = unitOfWork
  const revise = new ReviseCustomerReviewMaterials(dependencies),
    evaluate = new EvaluateCustomerReviewMaterials(dependencies)
  const revisionInput = (
    references: readonly ResolvedCustomerReviewMaterial[] = [],
    key = initial.requirements[0]!.key,
  ) => ({
    scope: base.scope,
    reviewId: initial.id,
    serviceId,
    period: clone(period),
    expectedRevisionId: state.head.revisionId,
    expectedGeneration: state.head.generation,
    logicalCommandId: randomUUID(),
    changes: [{ requirementKey: key, references: references.map((m) => clone(m.reference)) }],
  })
  const evaluationInput = (kind: 'tca' | 'economic' = 'tca') => ({
    scope: base.scope,
    reviewId: initial.id,
    materialRevisionId: state.head.revisionId!,
    expectedGeneration: state.head.generation,
    evaluationKind: kind,
    logicalCommandId: randomUUID(),
  })
  const rehash = async <T extends { payloadHash: string }>(value: T): Promise<T> => {
    const body: Record<string, unknown> = { ...value }
    delete body.payloadHash
    return { ...value, payloadHash: await hasher.sha256Hex(canonicalJson(body)) }
  }
  return {
    base,
    initial,
    context: base.context,
    scope: base.scope,
    serviceId,
    period,
    state,
    material,
    dependencies,
    revise,
    evaluate,
    revisionInput,
    evaluationInput,
    rehash,
  }
}
