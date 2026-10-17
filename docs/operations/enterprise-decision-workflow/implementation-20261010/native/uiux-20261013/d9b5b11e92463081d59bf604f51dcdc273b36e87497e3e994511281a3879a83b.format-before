import type {
  ServiceLifecycleState,
  CommercialContractStatus,
} from '@/application/enterprise/dtos/server-readable-state'
import { supplyChainCoverageLabels } from './supply-chain-display-labels'

const serviceLabels = {
  proposed: '제안 · 활성화 전',
  active: '운영 중',
  suspended: '운영 중단',
  retired: '운영 종료',
} satisfies Record<ServiceLifecycleState, string>

const contractLabels = {
  hypothesis: '가정 · 계약 체결 아님',
  quote: '견적 · 계약 체결 아님',
  executed: '체결 상태',
} satisfies Record<CommercialContractStatus, string>

type Props =
  | { readonly kind: 'service'; readonly value: ServiceLifecycleState }
  | { readonly kind: 'contract'; readonly value: CommercialContractStatus }
  | { readonly kind: 'costCoverage'; readonly value: keyof typeof supplyChainCoverageLabels }

/** 상태를 설명하며 원래 enum과 도메인 판정은 바꾸지 않습니다. */
export function ServerReadableState({ kind, value }: Props) {
  const label =
    kind === 'service'
      ? serviceLabels[value]
      : kind === 'contract'
        ? contractLabels[value]
        : supplyChainCoverageLabels[value]
  return (
    <>
      <span>{label}</span>
      <details>
        <summary>상태 원문</summary>
        <code>{value}</code>
      </details>
    </>
  )
}
