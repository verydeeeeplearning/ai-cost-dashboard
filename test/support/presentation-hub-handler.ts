import { randomUUID, createHash } from 'node:crypto'
import { fetchPresentationSource } from '@/infrastructure/enterprise/presentation-upstream'
import { z } from 'zod'
import { ReadPresentationCases } from '@/application/enterprise/use-cases/read-presentation-cases'
import { createPresentationCaseAccess } from '@/infrastructure/enterprise/presentation-case-target-reader'
import { installPresentationHubRuntime } from '@/infrastructure/enterprise/presentation-hub-runtime'
import { requireEvidenceReferenceAccess } from '@/application/enterprise/evidence-reference-access'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseApplicabilityTarget } from '@/domain/enterprise/evidence-source'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PresentationHubDetail } from '@/application/enterprise/dtos/presentation-hub'
import type { PresentationReadPlan } from '@/application/enterprise/dtos/presentation-cases'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import {
  presentationCsv,
  presentationFlatRows,
  presentationLabel,
  presentationBusinessValue,
} from '@/presentation/enterprise/presentation-values'
import type { prepareFullPresentation } from './presentation-full-seed'
import { presentationBillingFixture } from '@/infrastructure/enterprise/presentation-billing-inputs'
import { presentationCapacityReadPlan } from '@/infrastructure/enterprise/presentation-read-plan'
import { explainDecisionFollowupReason } from '@/presentation/enterprise/decision-followup-reasons'

export function installFullPresentationHub(
  f: Awaited<ReturnType<typeof prepareFullPresentation>>,
  origin: string,
  additionalReads: ReadonlyMap<string, readonly PresentationReadPlan[]> = new Map(),
) {
  if (f.receipt.state !== 'ready' || f.receipt.bindings.length !== 60)
    throw new Error('60개 사례의 준비가 끝나지 않았습니다.')
  const dataset = f.dataset,
    receipt = f.receipt,
    scope = { organizationId: receipt.organizationId, dataMode: 'demo' as const }
  const reader = new ReadPresentationCases({
    dataset,
    catalog: f.catalog,
    access: createPresentationCaseAccess(f.deps.unitOfWork),
    targets: f.targets,
  })
  const context = async () => ({
    actor: await f.deps.currentActor.current(),
    requestId: randomUUID(),
    now: new Date(),
  })
  const list = async () => {
    const input = {
      ...scope,
      sessionId: receipt.sessionId,
      datasetVersion: receipt.datasetVersion,
      limit: 50,
    }
    const result = await reader.executeAll(await context(), input)
    return result.items
  }
  const query = new URLSearchParams({
    ...scope,
    presentationSession: receipt.sessionId,
    dataset: receipt.datasetVersion,
  })
  const baseHref = `/enterprise/presentation?${query}`
  const plansFor = (binding: (typeof receipt.bindings)[number]) => {
    const capacity = presentationCapacityReadPlan(scope.organizationId, binding)
    return [
      ...(binding.reads ?? []),
      ...(additionalReads.get(binding.catalogKey) ?? []),
      ...(capacity ? [capacity] : []),
    ]
  }
  const model = z.enum(['claude-haiku-4-5', 'claude-sonnet-4-6'])
  const quantity = z.string().regex(/^[1-9][0-9]{0,11}$/)
  const apiEditSchema = z.strictObject({
    baselineModel: model,
    comparisonModel: model,
    requests: quantity,
    baselineInputTokens: quantity,
    comparisonInputTokens: quantity,
    outputTokens: quantity,
    cache: z.boolean(),
    batch: z.boolean(),
  })
  const displayServiceNames = Object.fromEntries(
    receipt.services.flatMap((s) => {
      const name = dataset.services.find((d) => d.key === s.key)!.name
      return [
        [s.entityId, name],
        [s.revisionId, name],
      ]
    }),
  )
  async function detail(key: string): Promise<PresentationHubDetail> {
    const binding = receipt.bindings.find((r) => r.catalogKey === key),
      definition = dataset.cases.find((r) => r.key === key)
    if (!definition || !binding?.reads?.length) throw new PlatformError('NOT_FOUND')
    const target = await f.targets.read(await context(), scope, binding.target)
    if (
      target.organizationId !== scope.organizationId ||
      target.dataMode !== 'demo' ||
      target.revisionId !== binding.target.revisionId ||
      target.entityId !== binding.target.entityId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const service = dataset.services.find((s) => s.key === definition.serviceKey)!,
      department = dataset.departments.find((d) => d.key === service.departmentKey)!
    const item = {
      key,
      family: definition.family,
      title: definition.title,
      conditionSummary: definition.conditionSummary,
      serviceName: service.name,
      departmentKey: department.key,
      departmentName: department.name,
      period: binding.period,
      state: target.state,
      href:
        baseHref +
        '&presentationCase=' +
        key +
        '&serviceId=' +
        binding.serviceId +
        '&serviceRevisionId=' +
        receipt.services.find((s) => s.entityId === binding.serviceId)!.revisionId,
    }
    const sections = []
    for (const plan of plansFor(binding)) {
      const response = await fetchPresentationSource(new URL(plan.path, origin), {
        method: plan.method,
        headers: {
          Origin: origin,
          Authorization: 'Bearer synthetic-session',
          ...(plan.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: plan.body ? JSON.stringify(plan.body) : undefined,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(60000),
      })
      if (response.status !== (plan.expectedStatus ?? 200))
        throw new Error(
          `${key}:${plan.key}:${response.status}:` + (await response.text()).slice(0, 300),
        )
      let source: unknown = response.status === 403 ? null : await response.json()
      if (plan.view === 'tca' && response.status === 200) {
        const evaluation = source as TcaEvaluationView
        if (evaluation.document && evaluation.access === 'available') {
          const pins = evaluation.document.scenario.tca
          const ledgerResponse = await fetchPresentationSource(
            new URL(
              `/api/organizations/${scope.organizationId}/enterprise/tca-ledger-revisions/${pins.ledgerRevisionId}?dataMode=demo&expectedLedgerHash=${pins.ledgerHash}`,
              origin,
            ),
            {
              headers: { Origin: origin, Authorization: 'Bearer synthetic-session' },
              redirect: 'error',
              cache: 'no-store',
              signal: AbortSignal.timeout(60000),
            },
          )
          if (!ledgerResponse.ok) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
          source = { ...evaluation, ledger: await ledgerResponse.json() }
        }
      }
      sections.push({
        key: plan.key,
        title: plan.title,
        view: plan.view,
        status: response.status,
        value:
          source && typeof source === 'object' && !Array.isArray(source)
            ? { ...source, displayServiceNames }
            : source,
      })
      const restrictions =
        source && typeof source === 'object' && 'currentRestrictions' in source
          ? source.currentRestrictions
          : null
      if (Array.isArray(restrictions) && restrictions.length > 0) {
        sections.push({
          key: plan.key + '-current-status',
          title: plan.title + ' · 현재 원천 상태',
          view: 'records' as const,
          status: response.status,
          value: {
            limitations: restrictions.map((reason) =>
              explainDecisionFollowupReason(String(reason)),
            ),
          },
        })
      }
    }
    return {
      item,
      editing: {
        target: binding.target,
        serviceId: binding.serviceId,
        serviceRevisionId: receipt.services.find((s) => s.entityId === binding.serviceId)!
          .revisionId,
        services: receipt.services.map((s) => ({
          entityId: s.entityId,
          revisionId: s.revisionId,
          name: dataset.services.find((d) => d.key === s.key)!.name,
        })),
        requests: plansFor(binding),
      },
      sections,
      ...(binding.workspace
        ? { workspaceHref: `${baseHref}&presentationCase=${key}&workspace=1` }
        : {}),
    }
  }
  async function reportRights(
    key: string,
    document: PresentationHubDetail,
    native = true,
    command?: string,
  ) {
    const binding = receipt.bindings.find((r) => r.catalogKey === key)!
    for (const plan of plansFor(binding))
      if (plan.report && native) {
        if (!command) throw new PlatformError('MALFORMED_REQUEST')
        const h = createHash('sha256')
          .update(command + ':' + plan.key)
          .digest('hex')
        const nativeCommand = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
        const response = await fetchPresentationSource(new URL(plan.report.path, origin), {
          method: 'POST',
          headers: {
            Origin: origin,
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            'Idempotency-Key': nativeCommand,
          },
          body: JSON.stringify(plan.report.body),
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
        })
        if (!response.ok) throw new PlatformError('FORBIDDEN')
        await response.arrayBuffer()
      }
    const refs = new Map<string, EnterpriseEvidenceRef>()
    const targets: EnterpriseApplicabilityTarget[] = receipt.services.map((s) => ({
      type: 'business_service',
      entityId: s.entityId,
      revisionId: s.revisionId,
    }))
    for (const b of receipt.bindings)
      if (b.target.kind === 'resource' || b.target.kind === 'contract')
        targets.push({
          type: b.target.kind === 'resource' ? 'resource_pool' : 'commercial_contract',
          entityId: b.target.entityId,
          revisionId: b.target.revisionId,
        })
    function visit(v: unknown) {
      if (!v || typeof v !== 'object') return
      const r = v as Record<string, unknown>
      if (
        (r.scope === 'organization' || r.scope === 'public') &&
        typeof r.dataType === 'string' &&
        typeof r.revisionId === 'string' &&
        typeof r.applicabilityRevisionId === 'string'
      )
        refs.set(
          r.revisionId + ':' + r.applicabilityRevisionId,
          r as unknown as EnterpriseEvidenceRef,
        )
      if (
        [
          'business_service',
          'commercial_contract',
          'resource_pool',
          'provider_offering',
          'catalog_reference',
        ].includes(String(r.type)) &&
        typeof r.revisionId === 'string'
      )
        targets.push(r as unknown as EnterpriseApplicabilityTarget)
      Object.values(v).forEach(visit)
    }
    document.sections.filter((s) => s.status === 200).forEach((s) => visit(s.value))
    const c = await context()
    await f.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const capacity = presentationCapacityReadPlan(scope.organizationId, binding)
      if (capacity) {
        for (const id of capacity.body!.usageRevisionIds as readonly string[]) {
          const usage = await tx.resources.getUsageRevision(scope, id)
          if (!usage || usage.poolRevisionId !== binding.target.revisionId)
            throw new PlatformError('NOT_FOUND')
          const source = await tx.resources.getUsageSource(scope, usage.sourceUsageId)
          if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
          for (const ref of source.evidence)
            refs.set(ref.revisionId + ':' + ref.applicabilityRevisionId, ref)
        }
      }
      await requireEvidenceReferenceAccess(
        tx,
        c,
        scope,
        [...refs.values()],
        targets,
        'internal_report',
      )
    })
  }
  async function handle(request: Request, command?: string) {
    const url = new URL(request.url),
      key = url.searchParams.get('case'),
      csv = url.searchParams.get('format') === 'csv'
    if (url.searchParams.getAll('case').length > 1 || url.searchParams.getAll('format').length > 1)
      throw new PlatformError('MALFORMED_REQUEST')
    const headers = { 'Cache-Control': 'private, no-store' }
    if (!key) {
      const items = (await list()).filter((r) => {
        const q = (url.searchParams.get('query') ?? '').toLocaleLowerCase('ko-KR')
        return (
          (!url.searchParams.get('family') || r.family === url.searchParams.get('family')) &&
          (!url.searchParams.get('department') ||
            r.departmentKey === url.searchParams.get('department')) &&
          (!url.searchParams.get('state') || r.state === url.searchParams.get('state')) &&
          [r.key, r.title, r.serviceName, r.departmentName, r.conditionSummary]
            .join(' ')
            .toLocaleLowerCase('ko-KR')
            .includes(q)
        )
      })
      return csv
        ? new Response(
            presentationCsv([
              ['사례', '제목', '서비스', '부서', '상태', '시작', '종료'],
              ...items.map((r) => [
                r.key,
                r.title,
                r.serviceName,
                r.departmentName,
                presentationLabel(r.state),
                r.period.start,
                r.period.end,
              ]),
            ]),
            {
              headers: {
                ...headers,
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': 'attachment; filename="cases.csv"',
              },
            },
          )
        : Response.json({ items, total: items.length }, { headers })
    }
    const value = await detail(key)
    if (url.searchParams.get('action') === 'billing-inputs') {
      if (key !== 'CS-G06' || csv) throw new PlatformError('MALFORMED_REQUEST')
      const source = presentationBillingFixture(
        `presentation-g06-v1:${scope.organizationId}:${receipt.sessionId}`,
        scope.organizationId,
      )
      return Response.json(
        {
          fixtureId: source.fixture.fixtureId,
          provider: source.fixture.provider,
          mixedCsv: source.mixedCsv,
          invoiceCsv: source.invoiceCsv,
        },
        { headers },
      )
    }
    if (!csv) return Response.json(value, { headers })
    await reportRights(key, value, false)
    const rows = [
      ['사례', '구분', '항목', '값'],
      ...value.sections.flatMap((s) =>
        s.status === 403
          ? [[key, s.title, '상태', '접근 제한']]
          : presentationFlatRows(presentationBusinessValue(s.value)).map((r) => [
              key,
              s.title,
              ...r,
            ]),
      ),
    ]
    const content = presentationCsv(rows)
    await reportRights(key, value, true, command)
    await f.targets.read(
      await context(),
      scope,
      receipt.bindings.find((r) => r.catalogKey === key)!.target,
    )
    return new Response(content, {
      headers: {
        ...headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${key}.csv"`,
      },
    })
  }
  installPresentationHubRuntime({
    origin,
    workspaces: receipt.bindings
      .filter((b) => b.workspace)
      .map((b) => ({
        ...scope,
        sessionId: receipt.sessionId,
        datasetVersion: receipt.datasetVersion,
        catalogKey: b.catalogKey,
        serviceId: b.serviceId,
        organizationName: dataset.organizationName,
        caseId: b.workspace!.caseId,
        evaluationRunId: b.workspace!.evaluationRunId,
        expectedFingerprint: b.workspace!.fingerprint,
      })),
    bootstrap: {
      ...scope,
      sessionId: receipt.sessionId,
      datasetVersion: receipt.datasetVersion,
      organizationName: dataset.organizationName,
      families: dataset.families,
      departments: dataset.departments,
    },
    mutate: async (request) => {
      const url = new URL(request.url),
        key = url.searchParams.get('case'),
        command = request.headers.get('idempotency-key')
      if (
        url.searchParams.get('action') === 'export-csv' &&
        url.searchParams.getAll('action').length === 1 &&
        url.searchParams.getAll('case').length <= 1 &&
        url.searchParams.getAll('format').length === 1 &&
        url.searchParams.get('format') === 'csv' &&
        z.uuid().safeParse(command).success
      )
        return handle(request, command!)
      if (
        url.searchParams.getAll('case').length !== 1 ||
        url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('action') !== 'api-edit' ||
        !['CS-A01', 'CS-A03', 'CS-A04', 'CS-A05'].includes(key ?? '') ||
        !z.uuid().safeParse(command).success ||
        url.searchParams.has('format')
      )
        throw new PlatformError('MALFORMED_REQUEST')
      const text = await request.text()
      if (text.length > 8192) throw new PlatformError('MALFORMED_REQUEST')
      let raw: unknown
      try {
        raw = JSON.parse(text)
      } catch {
        throw new PlatformError('MALFORMED_REQUEST')
      }
      const parsed = apiEditSchema.safeParse(raw)
      if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
      const binding = receipt.bindings.find((b) => b.catalogKey === key)
      if (!binding) throw new PlatformError('NOT_FOUND')
      const c = await context()
      await f.deps.unitOfWork.readSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.write',
        })
      })
      await f.targets.read(c, scope, binding.target)
      const value = await f.createApiEdit(key!, command!, parsed.data)
      return Response.json(value, {
        status: 201,
        headers: { 'Cache-Control': 'private, no-store' },
      })
    },
    handle,
  })
}
