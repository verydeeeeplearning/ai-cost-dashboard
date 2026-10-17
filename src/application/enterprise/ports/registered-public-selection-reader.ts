import type { SupplyChainEvidenceSelection } from '@/domain/enterprise/public-evidence-selection'
import type { SupplyChainPublicEvidenceValue } from '../dtos/supply-chain-comparison'

export interface RegisteredPublicSelection {
  readonly selection: SupplyChainEvidenceSelection
  readonly name: string
  readonly referenceManifestHash: string
  readonly referenceManifest: readonly {
    readonly id: string
    readonly hash: string
    readonly scope: 'public'
    readonly source: string
    readonly asOf: string
    readonly license: string | null
    readonly rights: 'public_reference' | 'unconfirmed'
  }[]
  readonly conditions: readonly {
    readonly field: string
    readonly value: string
    readonly unit: string | null
  }[]
  readonly missingFields: readonly string[]
  readonly allowedConclusions: readonly string[]
  readonly publicEvidence: readonly SupplyChainPublicEvidenceValue[]
}

/** 같은 snapshot의 공개 발행 상태·고정 refs만 해석하며 외부 조회를 하지 않습니다. */
export interface RegisteredPublicSelectionReader {
  read(
    selection: SupplyChainEvidenceSelection,
    purpose: 'read' | 'process',
  ): Promise<RegisteredPublicSelection>
}
