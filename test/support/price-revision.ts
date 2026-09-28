import type { PriceRevision } from '@/domain/platform/catalog/price-revision'

export function priceRevisionInput(overrides: Partial<PriceRevision> = {}): PriceRevision {
  return {
    id: 'price-one',
    scope: { kind: 'public' },
    logicalKey: 'native-api:gpt-4.1:input',
    modelId: 'gpt-4-1',
    optionId: 'api-gpt-4-1',
    provider: 'OpenAI',
    channel: 'native_api',
    region: null,
    dimension: 'input_token',
    unitQuantity: '1',
    rate: '0.00000200',
    currency: 'USD',
    conditions: {},
    effectiveFrom: '2026-09-28',
    effectiveUntil: null,
    effectiveDateStatus: 'confirmed',
    evidenceIds: ['evidence-one'],
    conversionFxRevisionId: null,
    contentHash: 'a'.repeat(64),
    ...overrides,
  }
}
