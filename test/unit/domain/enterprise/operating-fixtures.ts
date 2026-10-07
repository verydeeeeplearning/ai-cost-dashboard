import type { AiAssistedWorkInput } from '@/domain/enterprise/operating-time'

export const workInput: AiAssistedWorkInput = {
  scope: { organizationId: '11111111-1111-4111-8111-111111111111', dataMode: 'demo' },
  demand: {
    value: '20000',
    unit: 'item',
    populationId: 'monthly-inquiries',
    period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' },
  },
  baselineMinutesPerItem: '8',
  reviewMinutesPerItem: '3',
  acceptedAdjustmentMinutesPerItem: '3',
  fallbackMinutesPerItem: '8',
  acceptedFraction: '0.7',
  retryPolicy: { id: 'retry', maxAdditionalAttempts: 1, retryFraction: '0.1' },
  inputTokensPerCall: '3000',
  outputTokensPerCall: '500',
  operationsMinutes: '4800',
  appliedEffectRefs: [],
}
