import { expect, it } from 'vitest'
import {
  KepcoPublicElectricityLeaf,
  kepcoElectricitySnapshot,
  parseKepcoElectricitySnapshot,
} from '@/infrastructure/enterprise/kepco-public-electricity-leaf'
import { calculateKoreanElectricityCost } from '@/domain/enterprise/korean-electricity-cost'
import { electricityInput } from '../../../support/korean-electricity'
const request = {
  kind: 'korean_electricity' as const,
  revisionId: 'kepco-general-a2-2026-05-26',
  itemId: 'general-a2-high-a-iii',
}
it('공식 일반용갑II 선택III 요금 사실을 고정하고 산업용이나 현행 계절 달력으로 바꾸지 않는다', async () => {
  const leaf = new KepcoPublicElectricityLeaf({ findSourceRevision: async () => null })
  const input = await leaf.readInput(request)
  expect(input!.tariff.profile).toMatchObject({
    country: 'KR',
    contractType: 'general-a-II',
    voltage: 'high-a',
    option: 'III',
  })
  expect(input!.tariff.basicKrwPerKw).toBe('7170')
  expect(input!.seasonRates).toEqual({ summer: '142.6', springAutumn: '98.6', winter: '130.3' })
  expect(input!.tariff.bands.every((b) => b.krwPerKwh === null)).toBe(true)
  const fixed = await leaf.readFixed(request)
  expect(fixed).toMatchObject({
    sourceRevisionId: null,
    rawBytesHash: null,
    effectivePeriod: null,
    coverage: 'partial',
    syntheticDependency: false,
  })
  expect(input!.rights.permissions.process).toBe('denied')
  expect(input!.rights.permissions.store).not.toBe('allowed')
  expect(input!.rights.permissions.internal_report).not.toBe('allowed')
  await expect(
    leaf.readFixed({ ...request, expectedNormalizedHash: 'a'.repeat(64) }),
  ).rejects.toThrow()
  expect(await leaf.readInput({ ...request, itemId: 'industrial-high-a-III' })).toBeNull()
})
it('실제 기본단가를 기존 산술에 연결하되 미확인 시간대·조정·세금·최종 청구는 unknown으로 남긴다', async () => {
  const input = await new KepcoPublicElectricityLeaf().readInput(request)
  const original = electricityInput()
  const tariff = input!.tariff
  const result = calculateKoreanElectricityCost({
    ...original,
    profile: { ...tariff.profile, applicability: 'assumed' },
    tariffs: [tariff],
    invoicePolicy: null,
    basicCharges: original.basicCharges.map((b) => ({ ...b, tariffId: tariff.id })),
  })
  expect(result.basic.status === 'calculated' && result.basic.value.amount.toString()).toBe(
    '717000',
  )
  expect(
    result.allocatedBasic.status === 'calculated' && result.allocatedBasic.value.amount.toString(),
  ).toBe('358500')
  expect(result.energy.status).toBe('unknown')
  expect(result.adjustments.status).toBe('unknown')
  expect(result.taxes.status).toBe('unknown')
  expect(result.total).toMatchObject({ status: 'unknown' })
  expect(result.total).not.toHaveProperty('knownPartial')
})
it('strict snapshot은 임의효력·값·권리승격과 추가 필드를 거부한다', () => {
  expect(parseKepcoElectricitySnapshot(kepcoElectricitySnapshot())).toBeTruthy()
  for (const change of [
    (s: ReturnType<typeof kepcoElectricitySnapshot>) => Object.assign(s, { extra: 'unsupported' }),
    (s: ReturnType<typeof kepcoElectricitySnapshot>) =>
      Object.assign(s.rates, { basicKrwPerKw: '1' }),
    (s: ReturnType<typeof kepcoElectricitySnapshot>) =>
      Object.assign(s.rights.permissions, { process: 'allowed' }),
    (s: ReturnType<typeof kepcoElectricitySnapshot>) =>
      Object.assign(s, { effectiveUntil: '2030-01-01' }),
  ]) {
    const s = kepcoElectricitySnapshot()
    change(s)
    expect(() => parseKepcoElectricitySnapshot(s)).toThrow()
  }
})

it('항목 선택은 고정 프로필 조건을 맞추며 DB binding 없는 원천을 승인으로 취급하지 않는다', async () => {
  const sourceId = '00000000-0000-4000-8000-000000000991'
  const leaf = new KepcoPublicElectricityLeaf({
    findSourceRevision: async (marker) =>
      marker.startsWith('published-public-economic/1:kepco-general-a2-2026-05-26:')
        ? sourceId
        : null,
  })
  const inventory = await leaf.list()
  expect(inventory[0]!.revisions[0]!.itemCount).toBe(1)
  const selected = await leaf.listFixedItems({
    kind: request.kind,
    revisionId: request.revisionId,
    conditions: {
      country: 'KR',
      contractType: 'general-a-II',
      voltage: 'high-a',
      tariffOption: 'III',
    },
    limit: 1,
  })
  expect(selected).toHaveLength(1)
  expect((await leaf.readFixed(selected[0]!))!.sourceRevisionId).toBe(sourceId)
  expect((await leaf.readInput(selected[0]!))!.rights.permissions.process).toBe('denied')
  expect(
    await leaf.listFixedItems({
      kind: request.kind,
      revisionId: request.revisionId,
      conditions: { contractType: 'industrial' },
      limit: 1,
    }),
  ).toEqual([])
  expect(
    await leaf.listFixedItems({
      kind: request.kind,
      revisionId: request.revisionId,
      conditions: { season: 'springAutumn' },
      limit: 1,
    }),
  ).toEqual([])
})
