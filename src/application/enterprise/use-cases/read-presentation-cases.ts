import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  PresentationCaseBinding,
  PresentationCaseDefinition,
  PresentationCaseFamily,
  PresentationCaseList,
  PresentationCaseListItem,
  PresentationDataset,
  PresentationTargetView,
} from '../dtos/presentation-cases'
import type {
  PresentationCaseAccess,
  PresentationCaseCatalog,
  PresentationCaseTargetReader,
} from '../ports/presentation-case-catalog'

export interface ReadPresentationCasesInput extends EnterpriseScope {
  readonly sessionId: string
  readonly datasetVersion?: string
  readonly page?: number
  readonly limit?: number
  readonly query?: string
  readonly family?: PresentationCaseFamily
  readonly departmentKey?: string
  readonly state?: string
  readonly period?: 'all' | 'planning' | 'observation'
}

const inaccessible = (error: unknown) =>
  error instanceof PlatformError &&
  [
    'NOT_FOUND',
    'FORBIDDEN',
    'EVIDENCE_ACCESS_REVOKED',
    'VALIDATION_REQUIRED',
    'VALIDATION_BLOCKED',
  ].includes(error.code)

export class ReadPresentationCases {
  constructor(
    private readonly deps: {
      readonly dataset: PresentationDataset
      readonly catalog: PresentationCaseCatalog
      readonly access: PresentationCaseAccess
      readonly targets: PresentationCaseTargetReader
    },
  ) {}

  private checkTarget(
    scope: EnterpriseScope,
    binding: PresentationCaseBinding,
    view: PresentationTargetView,
  ) {
    if (
      view.organizationId.toLowerCase() !== scope.organizationId ||
      view.dataMode !== scope.dataMode ||
      view.entityId !== binding.target.entityId ||
      view.revisionId !== binding.target.revisionId ||
      view.kind !== binding.target.kind ||
      (view.kind === 'tca_ledger' && view.serviceId !== binding.serviceId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }

  private href(
    scope: EnterpriseScope,
    sessionId: string,
    row: PresentationCaseDefinition,
    binding: PresentationCaseBinding,
  ) {
    const root = `/enterprise/${scope.organizationId}`
    const target = binding.target
    let path: string
    switch (row.primaryScreen) {
      case 'economics':
        path =
          target.kind === 'tca_ledger'
            ? `${root}/tca-ledgers/${target.entityId}/economics`
            : `${root}/decision-cases/${target.entityId}/economics`
        break
      case 'operations':
        path = `${root}/services/${binding.serviceId}/operations`
        break
      case 'actuals':
        path = `${root}/services/${binding.serviceId}/actuals`
        break
      case 'resources':
        path = `${root}/resources/${target.entityId}`
        break
      case 'contracts':
        path = `${root}/commercial-contracts/${target.entityId}`
        break
      case 'portfolio':
        path = `${root}/portfolios/${target.entityId}/decision`
        break
      case 'commercial':
        path = `${root}/commercial-plans/${target.revisionId}`
        break
      default:
        path = `${root}/decision-cases/${target.entityId}/${row.primaryScreen === 'workspace' ? 'workspace' : row.primaryScreen}`
    }
    const query = new URLSearchParams({
      dataMode: 'demo',
      presentationSession: sessionId,
      presentationCase: row.key,
      dataset: this.deps.dataset.version,
      revision: target.revisionId,
    })
    return `${path}?${query}`
  }

  async executeAll(
    context: RequestContext,
    input: Omit<ReadPresentationCasesInput, 'page' | 'limit'>,
  ): Promise<PresentationCaseList> {
    return this.read(
      context,
      { ...input, page: 1, limit: this.deps.dataset.cases.length },
      this.deps.dataset.cases.length,
    )
  }
  async execute(
    context: RequestContext,
    input: ReadPresentationCasesInput,
  ): Promise<PresentationCaseList> {
    return this.read(context, input, 50)
  }
  private async read(
    context: RequestContext,
    input: ReadPresentationCasesInput,
    maximumLimit: number,
  ): Promise<PresentationCaseList> {
    assertEnterpriseScope(input)
    assertEnterpriseUuid(input.sessionId, 'sessionId')
    if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
    const scope: EnterpriseScope = {
      organizationId: input.organizationId.toLowerCase(),
      dataMode: 'demo',
    }
    const page = input.page ?? 1
    const limit = input.limit ?? 20
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 1_000_000 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > maximumLimit ||
      (input.query !== undefined &&
        (typeof input.query !== 'string' || input.query.length > 200)) ||
      (input.state !== undefined && (typeof input.state !== 'string' || input.state.length > 80)) ||
      (input.family !== undefined &&
        !this.deps.dataset.families.some((f) => f.key === input.family)) ||
      (input.departmentKey !== undefined &&
        !this.deps.dataset.departments.some((d) => d.key === input.departmentKey)) ||
      (input.period !== undefined && !['all', 'planning', 'observation'].includes(input.period))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    await this.deps.access.requireRead(context, scope)
    const receipt = await this.deps.catalog.get({
      ...scope,
      sessionId: input.sessionId.toLowerCase(),
      datasetVersion: input.datasetVersion ?? this.deps.dataset.version,
    })
    if (!receipt) throw new PlatformError('NOT_FOUND')
    if (
      receipt.organizationId !== scope.organizationId ||
      receipt.dataMode !== 'demo' ||
      receipt.sessionId !== input.sessionId.toLowerCase() ||
      receipt.datasetVersion !== this.deps.dataset.version
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (receipt.state !== 'ready') throw new PlatformError('RUN_INCOMPLETE')
    const query = input.query?.trim().toLocaleLowerCase('ko-KR') ?? ''
    const items: { item: PresentationCaseListItem; binding: PresentationCaseBinding }[] = []
    const candidates: {
      row: PresentationCaseDefinition
      service: PresentationDataset['services'][number]
      department: PresentationDataset['departments'][number]
      binding: PresentationCaseBinding
    }[] = []
    for (const row of this.deps.dataset.cases) {
      const service = this.deps.dataset.services.find((s) => s.key === row.serviceKey)!
      const department = this.deps.dataset.departments.find((d) => d.key === service.departmentKey)!
      if (input.family && input.family !== row.family) continue
      if (input.departmentKey && input.departmentKey !== department.key) continue
      if (
        query &&
        ![row.title, service.name, department.name, row.conditionSummary].some((text) =>
          text.toLocaleLowerCase('ko-KR').includes(query),
        )
      )
        continue
      const binding = receipt.bindings.find((b) => b.catalogKey === row.key)
      const pinnedService = receipt.services.find((s) => s.key === row.serviceKey)
      if (!binding || !pinnedService || binding.serviceId !== pinnedService.entityId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (input.period && input.period !== 'all') {
        const period =
          input.period === 'planning'
            ? this.deps.dataset.planningPeriod
            : this.deps.dataset.observationPeriod
        if (
          Date.parse(binding.period.start) < Date.parse(period.start) ||
          Date.parse(binding.period.end) > Date.parse(period.end) ||
          binding.period.timeZone !== period.timeZone
        )
          continue
      }
      candidates.push({ row, service, department, binding })
    }
    const readTargets = async (targets: readonly PresentationCaseBinding['target'][]) => {
      if (this.deps.targets.readMany) {
        const result = await this.deps.targets.readMany(context, scope, targets)
        if (result.length !== targets.length) throw new PlatformError('INTEGRITY_VIOLATION')
        return result
      }
      const result: PromiseSettledResult<PresentationTargetView>[] = []
      for (const target of targets) {
        try {
          result.push({
            status: 'fulfilled',
            value: await this.deps.targets.read(context, scope, target),
          })
        } catch (reason) {
          result.push({ status: 'rejected', reason })
        }
      }
      return result
    }
    const views = await readTargets(candidates.map((row) => row.binding.target))
    for (const [index, candidate] of candidates.entries()) {
      const { row, service, department, binding } = candidate
      const read = views[index]!
      if (read.status === 'rejected') {
        if (inaccessible(read.reason)) continue
        throw read.reason
      }
      const view = read.value
      this.checkTarget(scope, binding, view)
      if (input.state && input.state !== view.state) continue
      items.push({
        binding,
        item: {
          key: row.key,
          family: row.family,
          title: row.title,
          conditionSummary: row.conditionSummary,
          serviceName: service.name,
          departmentKey: department.key,
          departmentName: department.name,
          period: binding.period,
          state: view.state,
          href: this.href(scope, receipt.sessionId, row, binding),
        },
      })
    }
    const selected = items.slice((page - 1) * limit, page * limit)
    const currentViews = await readTargets(selected.map((row) => row.binding.target))
    for (const [index, row] of selected.entries()) {
      const read = currentViews[index]!
      if (read.status === 'rejected') {
        if (inaccessible(read.reason)) throw new PlatformError('FINGERPRINT_CHANGED')
        throw read.reason
      }
      const current = read.value
      this.checkTarget(scope, row.binding, current)
      if (current.state !== row.item.state) throw new PlatformError('FINGERPRINT_CHANGED')
    }
    await this.deps.access.requireRead(context, scope)
    return {
      items: selected.map((row) => row.item),
      total: items.length,
      page,
      limit,
      datasetVersion: receipt.datasetVersion,
      sessionId: receipt.sessionId,
    }
  }
}
