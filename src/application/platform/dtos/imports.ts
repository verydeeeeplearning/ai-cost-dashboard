import type { FieldIssue } from '@/application/errors'
export interface ImportRequest {
  readonly items: readonly {
    readonly clientId: string
    readonly name: string
    readonly savedAt?: string
    readonly scenario: unknown
  }[]
}
export interface ImportItemDto {
  readonly clientId: string
  readonly status: 'created' | 'duplicate' | 'invalid'
  readonly scenarioId?: string
  readonly revisionId?: string
  readonly finalName?: string
  readonly existingScenarioId?: string
  readonly errorCode?: string
  readonly fieldErrors?: readonly FieldIssue[]
}
export interface ImportResultDto {
  readonly results: readonly ImportItemDto[]
  readonly created: number
  readonly duplicates: number
  readonly invalid: number
}
