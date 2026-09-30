import { describe, expect, it } from 'vitest'
import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import { contractViolations } from '../../../support/source-connector-contract'

const URL = 'https://openrouter.ai/api/v1/models'
const EMPTY_VALUES = Object.fromEntries(
  [
    'optionId',
    'region',
    'effectiveUntil',
    'batch',
    'contextFrom',
    'contextUntil',
    'commitmentMonths',
    'billingPeriod',
  ].map((field) => [field, '']),
) as Record<
  | 'optionId'
  | 'region'
  | 'effectiveUntil'
  | 'batch'
  | 'contextFrom'
  | 'contextUntil'
  | 'commitmentMonths'
  | 'billingPeriod',
  string
>
const BODY = JSON.stringify({ data: [{ id: 'vendor/model', pricing: { prompt: '0.000002' } }] })

/** 원문 1개를 읽어 가격 행 1개를 만드는 가짜 커넥터다. 인자로 규칙 위반을 만든다. */
function fakeConnector(
  http: SourceHttpClient,
  options: {
    readonly url?: string
    readonly rate?: string
    readonly evidenceBytes?: (bytes: Uint8Array) => Uint8Array
    readonly nextCursor?: (cursor: string | null) => string | null
  } = {},
): SourceConnector {
  return {
    parserVersion: 'fake/1',
    fetchPage: async (cursor): Promise<SourcePage> => {
      const response = await http.get(options.url ?? URL, 'application/json')
      const text = new TextDecoder().decode(response.bytes)
      let body: { data?: { pricing?: { prompt?: string } }[] }
      try {
        body = JSON.parse(text) as typeof body
      } catch {
        throw new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', '구조가 다르다.', false)
      }
      const prompt = body.data?.[0]?.pricing?.prompt
      if (prompt === undefined)
        throw new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', '구조가 다르다.', false)
      return {
        evidence: {
          sourceUrl: response.url,
          contentType: 'application/json',
          bytes: options.evidenceBytes?.(response.bytes) ?? response.bytes,
          observedAt: response.observedAt,
          metadata: {},
        },
        rows: [
          {
            rowNumber: 1,
            location: 'data[0].pricing.prompt',
            values: {
              ...EMPTY_VALUES,
              provider: 'OpenRouter',
              channel: 'openrouter',
              modelId: 'vendor/model',
              dimension: 'input_token',
              unitQuantity: '1',
              rate: options.rate ?? prompt,
              currency: 'USD',
              effectiveFrom: '2026-09-30',
              sourceRef: URL,
            },
          },
        ],
        skipped: [],
        nextCursor: options.nextCursor?.(cursor) ?? null,
      }
    },
  }
}

const base = {
  connectorType: 'openrouter-models',
  responses: () => ({ body: BODY, contentType: 'application/json' }),
  broken: { body: '{"unexpected":true}', contentType: 'application/json' },
}

describe('수집 커넥터 공통 계약 시험 틀(2D 7-1, Test 7.1)', () => {
  it('규칙을 지키는 커넥터는 위반이 없다', async () => {
    // Act
    const violations = await contractViolations({ ...base, create: (http) => fakeConnector(http) })

    // Assert
    expect(violations).toEqual([])
  })

  it('원문에 없는 값을 만들거나, 원문과 다른 근거를 저장하면 위반이다', async () => {
    // Act
    const generated = await contractViolations({
      ...base,
      create: (http) => fakeConnector(http, { rate: '2' }),
    })
    const evidence = await contractViolations({
      ...base,
      create: (http) => fakeConnector(http, { evidenceBytes: () => new Uint8Array([1]) }),
    })

    // Assert
    expect(generated).toEqual(['VALUE_NOT_IN_SOURCE:data[0].pricing.prompt:rate'])
    expect(evidence).toEqual(['EVIDENCE_NOT_RAW:0'])
  })

  it('등록하지 않은 주소를 요청하거나, 페이지가 끝나지 않으면 위반이다', async () => {
    // Act
    const unregistered = await contractViolations({
      ...base,
      create: (http) => fakeConnector(http, { url: 'https://example.com/api/v1/models' }),
    })
    const endless = await contractViolations({
      ...base,
      maxPages: 3,
      create: (http) => fakeConnector(http, { nextCursor: (cursor) => `${cursor ?? ''}x` }),
    })

    // Assert
    expect(unregistered).toEqual(['REQUEST_REJECTED:SOURCE_URL_NOT_ALLOWED'])
    expect(endless).toEqual(['PAGES_NOT_FINISHED:3'])
  })

  it('구조가 다른 응답에서 페이지를 만들거나, 구조 변경이 아닌 오류를 던지면 위반이다', async () => {
    // Act
    const tolerant = await contractViolations({
      ...base,
      broken: { body: BODY, contentType: 'application/json' },
      create: (http) => fakeConnector(http),
    })

    // Assert
    expect(tolerant).toEqual(['BROKEN_RESPONSE_ACCEPTED'])
  })
})
