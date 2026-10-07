import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const },
  id = '00000000-0000-4000-8000-000000000301'
describe('실적 서버 CAS와 경제성 요청 계약', () => {
  it('검증 receipt는 import view와 구분한다', async () => {
    const receipt = { importId: id, generation: 1, validationHash: 'a'.repeat(64) },
      fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(receipt))),
      client = new EnterpriseObservationApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher }),
      )
    expect(
      await client.validateMeasurement(
        scope,
        id,
        { expectedGeneration: 0, mappingRevisionId: id },
        'validation-command',
      ),
    ).toEqual(receipt)
  })

  it('GET 고정 revisionNo를 다음 CAS generation으로 사용한다', async () => {
    const fetcher = vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ revision: { id, revisionNo: 2 }, syntheticDependency: true }),
          ),
        ),
      client = new EnterpriseObservationApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher }),
      )
    expect((await client.readDataset(scope, id)).generation).toBe(2)
  })
  it('같은 dataset 정정·낡은 CAS·멱등키를 서버에 그대로 보존한다', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}')),
      client = new EnterpriseObservationApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher }),
      ),
      input = {
        datasetId: id,
        expectedImportGeneration: 1,
        validationHash: 'a'.repeat(64),
        expectedRevisionId: id,
        expectedGeneration: 2,
      }
    await client.confirmMeasurement(scope, id, input, 'stable-confirm')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ ...input, dataMode: 'demo' })
    expect(fetcher.mock.calls[0]?.[1].headers['Idempotency-Key']).toBe('stable-confirm')
  })
  it('과거 고정 조회와 새 경제성 실행의 mode·고정참조·투자가정을 분리한다', async () => {
    const fetcher = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ revision: { id, revisionNo: 1 }, syntheticDependency: true }),
          ),
        )
        .mockResolvedValue(new Response('{}')),
      client = new EnterpriseObservationApiClient(
        new PlatformApiClient({ getToken: async () => 'synthetic-session', fetcher }),
      )
    await client.readDataset(scope, id)
    await client.evaluateEconomic(
      scope,
      {
        serviceId: id,
        costLedgerRevisionId: id,
        outcomeDatasetRevisionId: id,
        valueRevisionIds: [],
        investmentAssumption: '10000000',
      },
      'economic-command',
    )
    expect(fetcher.mock.calls[0]?.[0]).toContain('?dataMode=demo')
    expect(JSON.parse(fetcher.mock.calls[1]?.[1].body)).toMatchObject({
      dataMode: 'demo',
      investmentAssumption: '10000000',
    })
  })
})
