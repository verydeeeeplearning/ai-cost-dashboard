import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'
import type { ProjectUserRef } from './projects'

export interface PublicLinkDto {
  readonly id: string
  readonly revisionId: string
  readonly createdBy: ProjectUserRef
  readonly createdAt: string
  readonly revokedBy: ProjectUserRef | null
  readonly revokedAt: string | null
}
/** 주소는 최초 발급 응답에만 있다. 같은 요청의 재전송에는 null이다. */
export interface IssuedPublicLinkDto {
  readonly link: PublicLinkDto
  readonly token: string | null
  readonly url: string | null
}
export interface OrganizationPublicLinkDto extends PublicLinkDto {
  readonly project: { readonly id: string; readonly name: string }
  readonly scenario: { readonly id: string; readonly name: string }
  readonly revisionNumber: number
}
export interface SharedRevisionDto {
  readonly scenarioName: string
  readonly revisionNumber: number
  readonly savedAt: string
  readonly input: ScenarioInput
  readonly release: {
    readonly releaseId: string
    readonly title: string
    readonly priceAsOf: string
    readonly verification: string
  }
  readonly run: {
    readonly calculationKey: string | null
    readonly status: 'completed' | 'failed'
    readonly completeness: 'complete' | 'incomplete' | null
    readonly engineVersion: string
    readonly manifest: Omit<CalculationManifest, 'scenarioRevisionId'>
    readonly resultDocument: ResultDocumentDto | null
    readonly resultHash: string | null
    readonly createdAt: string
  } | null
}
