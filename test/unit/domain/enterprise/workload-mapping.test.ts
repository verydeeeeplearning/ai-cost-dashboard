import { describe, it, expect } from 'vitest'
import {
  assertWorkloadRegistration,
  assertWorkloadSplitPolicy,
  assertWorkloadSplitMatches,
} from '@/domain/enterprise/workload-mapping'
import {
  mappingMeta,
  mappingId,
  mappingSource,
  mappingRevision,
  mappingAllocation,
} from '../../../support/workload-mapping-fixtures'
const registration = () => ({
  ...mappingSource,
  ...mappingMeta(mappingSource.projectWorkloadId),
  scenarioId: mappingId(8),
  scenarioHeadRevisionId: mappingSource.scenarioRevisionId,
  sourceInputHash: 'b'.repeat(64),
  quantityBasis: 'declared_assumption' as const,
  assumptionReason: '합성 수량 가정',
  syntheticDependency: true as const,
})
const policy = () => ({
  ...mappingRevision(),
  kind: 'workload_split_policy' as const,
  reason: '원천100을 서비스60/30과 미배분10으로 명시 분할',
  id: mappingId(7),
  entityId: mappingId(30),
  splitPolicyRevisionId: null,
})
describe('명시적 프로젝트 업무와 typed 분할 정책', () => {
  it('등록 수량은 서버 고정 가정이며 UUID 원천·시나리오·hash를 보존한다', () => {
    expect(() => assertWorkloadRegistration(registration())).not.toThrow()
    expect(() =>
      assertWorkloadRegistration({ ...registration(), quantityBasis: 'observed' } as never),
    ).toThrow()
    expect(() =>
      assertWorkloadRegistration({ ...registration(), entityId: mappingId(99) }),
    ).toThrow()
  })
  it('100 원량과 60/30/10 수량·0.6/0.3/0.1 비중을 보존한다', () => {
    expect(() => assertWorkloadSplitPolicy(policy(), mappingSource)).not.toThrow()
    expect(() =>
      assertWorkloadSplitMatches(policy(), mappingRevision(), mappingSource),
    ).not.toThrow()
  })
  it('하나의 원량을 두 서비스에 전부 연결하거나 미배분을 누락하지 못한다', () => {
    expect(() =>
      assertWorkloadSplitPolicy(
        {
          ...policy(),
          allocations: [mappingAllocation(10, '100', '1'), mappingAllocation(20, '100', '1')],
          unallocatedQuantity: '0',
          unallocatedShare: '0',
        },
        mappingSource,
      ),
    ).toThrow()
    expect(() =>
      assertWorkloadSplitPolicy({ ...policy(), unallocatedQuantity: '0' }, mappingSource),
    ).toThrow()
  })
  it('다른 고정 정책과 기간·단위·모집단을 자동 연결하지 않는다', () => {
    expect(() =>
      assertWorkloadSplitMatches(
        { ...policy(), id: mappingId(70) },
        mappingRevision(),
        mappingSource,
      ),
    ).toThrow()
    expect(() =>
      assertWorkloadSplitPolicy(
        { ...policy(), sourceQuantity: { ...mappingSource.quantity, unit: 'item' } },
        mappingSource,
      ),
    ).toThrow()
    expect(() =>
      assertWorkloadSplitPolicy(
        { ...policy(), sourceQuantity: { ...mappingSource.quantity, populationId: 'other' } },
        mappingSource,
      ),
    ).toThrow()
  })
})
