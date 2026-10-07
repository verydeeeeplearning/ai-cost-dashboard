import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertServiceWorkloadBindingRevision,
  type ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
import { decisionPeriod, decisionScope, metadata, uid } from './decision-fixtures'

const source = {
  ...decisionScope,
  projectId: uid(30),
  projectWorkloadId: uid(31),
  scenarioRevisionId: uid(32),
  templateWorkloadId: 'chatbot',
  quantity: {
    value: '100',
    unit: 'item' as const,
    period: decisionPeriod,
    populationId: 'requests',
  },
}
const binding: ServiceWorkloadBindingRevision = {
  ...metadata(34, 33),
  ...decisionScope,
  projectId: source.projectId,
  projectWorkloadId: source.projectWorkloadId,
  scenarioRevisionId: source.scenarioRevisionId,
  templateWorkloadId: source.templateWorkloadId,
  sourceQuantity: source.quantity,
  splitPolicyRevisionId: uid(35),
  allocations: [
    {
      ...decisionScope,
      serviceId: uid(1),
      serviceRevisionId: uid(2),
      quantity: '60',
      share: '0.6',
    },
    {
      ...decisionScope,
      serviceId: uid(10),
      serviceRevisionId: uid(11),
      quantity: '30',
      share: '0.3',
    },
  ],
  unallocatedQuantity: '10',
  unallocatedShare: '0.1',
  evidence: [
    {
      scope: 'public',
      dataType: 'synthetic_fixture',
      revisionId: 'demo-binding-v1',
      applicabilityRevisionId: 'demo-v1',
    },
  ],
}

describe('기존 업무의 서비스 분할 대응', () => {
  it('분할 수량·비중·미배분을 보존하고 기존 시나리오를 수정하지 않는다', () => {
    const before = JSON.stringify(source)
    expect(() => assertServiceWorkloadBindingRevision(binding, source)).not.toThrow()
    expect(JSON.stringify(source)).toBe(before)
    expect('serviceId' in source).toBe(false)
  })
  it('같은 템플릿의 다른 프로젝트를 자동 연결하지 않는다', () => {
    expect(() =>
      assertServiceWorkloadBindingRevision(binding, { ...source, projectId: uid(99) }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertServiceWorkloadBindingRevision(binding, { ...source, projectWorkloadId: uid(99) }),
    ).toThrow(InvalidInputError)
  })
  it('원량 전체의 이중 연결과 비중·분할 정책 누락을 거부한다', () => {
    expect(() =>
      assertServiceWorkloadBindingRevision(
        {
          ...binding,
          allocations: binding.allocations.map((allocation) => ({
            ...allocation,
            quantity: '100',
            share: '1',
          })),
        },
        source,
      ),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertServiceWorkloadBindingRevision({ ...binding, splitPolicyRevisionId: null }, source),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertServiceWorkloadBindingRevision({ ...binding, unallocatedQuantity: '0' }, source),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertServiceWorkloadBindingRevision(
        {
          ...binding,
          allocations: [
            { ...binding.allocations[0]!, dataMode: 'customer' },
            binding.allocations[1]!,
          ],
        },
        source,
      ),
    ).toThrow(InvalidInputError)
  })
})
