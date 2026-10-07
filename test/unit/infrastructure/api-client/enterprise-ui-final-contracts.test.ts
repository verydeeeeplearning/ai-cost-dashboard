import { enterpriseServerPath } from '@/infrastructure/api-client/enterprise-wire'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'
import {
  EnterpriseTcaLedgerApiClient,
  tcaServerLedgerDraft,
  type TcaServerLedger,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import {
  tcaBoundaryFieldsSchema,
  tcaAssumptionLineFieldsSchema,
} from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { fixture as costFixture } from '../../domain/tca/ledger-fixture'
import { describe, it, expect } from 'vitest'
import { EnterpriseOperationsApiClient } from '@/infrastructure/api-client/enterprise-operations-api-client'
import { EnterpriseServiceOutcomesApiClient } from '@/infrastructure/api-client/enterprise-service-outcomes-api-client'
import { EnterpriseWorkloadMappingApiClient } from '@/infrastructure/api-client/enterprise-workload-mapping-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { EnterpriseWire } from '@/infrastructure/api-client/enterprise-wire'
import type { OperatingEditFields } from '@/application/enterprise/use-cases/enterprise-operations'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import {
  operatingModelEditSchema,
  operatingDemandEditSchema,
} from '@/infrastructure/http/routes/enterprise-operations-api'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const id = '00000000-0000-4000-8000-000000000401'
const modelFields = () => {
  const r = operatingRecordFixture(),
    { scope: unused, ...model } = r.model,
    { scope: unused2, ...assisted } = r.assisted
  void unused
  void unused2
  return {
    kind: 'operating_model' as const,
    name: r.name,
    serviceId: r.serviceId,
    serviceRevisionId: r.serviceRevisionId,
    model,
    assisted,
    pricing: null,
    laborDatasetRevisionId: null,
    evidenceRefs: [],
  }
}
describe('UI 최종 strict 서버 계약과 취소·재시도 경계', () => {
  it('commercial_plan 조회를 허용하고 query·fragment·상위경로 삽입은 거부한다', async () => {
    let path = ''
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-session',
      fetcher: async (url) => {
        path = String(url)
        return Response.json({})
      },
    })
    await new EnterpriseObservationRecordApiClient(api).read(scope, 'commercial_plan', id)
    expect(path).toContain(`/observations/commercial_plan/${id}?dataMode=demo`)
    for (const segment of [
      'observations/../other',
      'observations/x?dataMode=customer',
      'observations/x#private',
      'observations//x',
    ])
      expect(() => enterpriseServerPath(scope, segment)).toThrow()
  })
  it('현재 고정 원장 정정은 서버 metadata를 보내지 않고 동일 CAS·멱등 키를 사용한다', async () => {
    const cost = costFixture(),
      view = JSON.parse(
        JSON.stringify({
          ...scope,
          ledgerId: cost.ledger.entityId,
          generation: 3,
          boundary: cost.boundary,
          revision: cost.ledger,
        }),
      ) as TcaServerLedger,
      draft = tcaServerLedgerDraft(view)
    expect(tcaBoundaryFieldsSchema.safeParse(draft.boundary).success).toBe(true)
    for (const line of draft.lines) {
      expect(tcaAssumptionLineFieldsSchema.safeParse(line).success).toBe(true)
      expect(line).not.toHaveProperty('origin')
      expect(line).not.toHaveProperty('createdBy')
      expect(line).not.toHaveProperty('economicEventId')
    }
    let body: Record<string, unknown> | undefined
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-session',
      fetcher: async (_url, input) => {
        body = JSON.parse(String(input?.body))
        expect(new Headers(input?.headers).get('Idempotency-Key')).toBe('fixed-ledger-key')
        return Response.json(view)
      },
    })
    await new EnterpriseTcaLedgerApiClient(api).save(scope, draft, view, 'fixed-ledger-key')
    expect(body).toMatchObject({
      expectedGeneration: 3,
      expectedRevisionId: view.revision.id,
      dataMode: 'demo',
    })
  })

  it('운영 명령 discriminator는 서버가 생성하고 strict HTTP fields에 넣지 않는다', async () => {
    const fields = modelFields()
    let body: unknown
    const client = new EnterpriseOperationsApiClient(
      new PlatformApiClient({
        getToken: async () => 'synthetic-session',
        fetcher: async (_url, input) => {
          body = JSON.parse(String(input?.body))
          const parsed = operatingModelEditSchema.safeParse((body as { fields: unknown }).fields)
          expect(parsed.success).toBe(true)
          return Response.json({ identity: { id }, revision: { id } })
        },
      }),
    )
    await client.create(
      scope,
      operatingToJson(fields) as EnterpriseWire<OperatingEditFields>,
      'stable-model-key',
    )
    expect(body).toMatchObject({ dataMode: 'demo', fields: { name: fields.name } })
    expect((body as { fields: object }).fields).not.toHaveProperty('kind')
  })
  it('401 토큰 갱신에서 고정 CAS와 같은 요청 키·금액 문자열을 보존한다', async () => {
    const requests: RequestInit[] = [],
      fields = {
        kind: 'demand_policy' as const,
        name: '합성 대기',
        operatingRevisionId: id,
        evidenceRefs: [],
        policy: {
          period: operatingRecordFixture().model.period,
          populationId: 'monthly-inquiries',
          unit: 'item' as const,
          limit: '18000.01',
          overflowDisposition: 'queued' as const,
          alternativeQuality: null,
        },
      }
    const client = new EnterpriseOperationsApiClient(
      new PlatformApiClient({
        getToken: async () => 'synthetic-session',
        fetcher: async (_url, input) => {
          requests.push(input!)
          const body = JSON.parse(String(input?.body))
          expect(operatingDemandEditSchema.safeParse(body.fields).success).toBe(true)
          return requests.length === 1
            ? Response.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
            : Response.json({ identity: { id }, revision: { id } })
        },
      }),
    )
    await client.revise(scope, id, fields, id, 7, 'fixed-cas-key')
    expect(requests).toHaveLength(2)
    expect(requests[0]!.body).toEqual(requests[1]!.body)
    expect(new Headers(requests[1]!.headers).get('Idempotency-Key')).toBe('fixed-cas-key')
    expect(JSON.parse(String(requests[1]!.body))).toMatchObject({
      expectedRevisionId: id,
      expectedGeneration: 7,
      fields: { policy: { limit: '18000.01' } },
    })
  })
  it('중단된 화면 조회는 토큰이나 fetch를 시작하지 않는다', async () => {
    let called = 0
    const controller = new AbortController()
    controller.abort()
    const api = new PlatformApiClient({
      getToken: async () => {
        called++
        return 'synthetic-session'
      },
      fetcher: async () => {
        called++
        return Response.json({})
      },
    })
    await expect(
      new EnterpriseWorkloadMappingApiClient(api).source(scope, id, id, controller.signal),
    ).rejects.toThrow()
    expect(called).toBe(0)
  })
  it('원천·고정 ID 경로 삽입은 서버 호출 전에 거부한다', async () => {
    let called = 0
    const api = new PlatformApiClient({
      getToken: async () => {
        called++
        return 'synthetic-session'
      },
    })
    expect(() =>
      new EnterpriseServiceOutcomesApiClient(api).read(
        scope,
        '../other-org',
        id,
        'outcome_definition',
      ),
    ).toThrow()
    expect(called).toBe(0)
  })
  it('서비스 성과 저장은 공통 typed fields와 parent만 보내고 서버 개정 그대로 반환한다', async () => {
    let body: unknown
    const returned = { id, revisionNo: 2, parentRevisionId: id }
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-session',
      fetcher: async (_url, input) => {
        body = JSON.parse(String(input?.body))
        return Response.json(returned)
      },
    })
    const saved = await new EnterpriseServiceOutcomesApiClient(api).save(
      scope,
      {
        serviceId: id,
        kind: 'requirement',
        parentRevisionId: id,
        fields: {
          definitionRevisionId: id,
          status: 'complete',
          period: operatingRecordFixture().model.period,
          populationId: 'monthly-inquiries',
          unit: 'item',
          minimumQualityScore: null,
          maximumE2eMs: null,
          maximumAttempts: 2,
        },
      },
      'outcome-key',
    )
    expect(saved).toEqual(returned)
    expect(body).not.toHaveProperty('createdBy')
    expect(body).not.toHaveProperty('id')
    expect(body).toMatchObject({ dataMode: 'demo', kind: 'requirement', parentRevisionId: id })
  })
})
