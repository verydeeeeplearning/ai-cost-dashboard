import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  AwsPublicGpuEconomicRegistry,
  prepareAwsPublicGpuSources,
  awsPublicGpuAttribution,
} from '@/infrastructure/enterprise/aws-public-gpu-economic-registry'
import { parseAwsGpuSnapshot } from '@/infrastructure/persistence/aws-public-gpu-snapshot-schema'
import snapshot from '@/infrastructure/reference-data/public-economic/aws-ec2-tokyo-gpu-2026-10-11.json'

describe('AWS 도쿄의 실제 공개 GPU 인스턴스 가격 snapshot', () => {
  const registry = new AwsPublicGpuEconomicRegistry({ findSourceRevision: async () => null })
  const request = {
    kind: 'gpu_price' as const,
    revisionId: snapshot.revisionId,
    itemId: 'p5.4xlarge:linux:on_demand',
  }
  it('실제 공개 JSON 원문과 rateCode·구성·raw rate·발행시각이 일치합니다', () => {
    const bytes = readFileSync(
      'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi12-public-gpu-capture/tokyo-linux-original.json',
    )
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(snapshot.rawBytesHash)
    const source = JSON.parse(bytes.toString('utf8'))
    expect(source.manifest.hawkFilePublicationDate).toBe(snapshot.publishedAt)
    for (const row of snapshot.configurations) {
      const matches = Object.values(source.regions[row.regionName]).filter(
        (value: unknown) =>
          (value as Record<string, unknown>)['Instance Type'] === row.instanceType,
      ) as Record<string, unknown>[]
      expect(matches).toHaveLength(1)
      expect(matches[0]).toMatchObject({
        price: row.rawRate,
        rateCode: row.rateCode,
        vCPU: String(row.vcpus),
        Memory: row.instanceMemory,
        Storage: row.localStorage,
        'Network Performance': row.networkPerformance,
        'Operating System': row.operatingSystem,
        'Pre Installed S/W': row.preInstalledSoftware,
      })
    }
  })
  it('1GPU 구성과 8GPU 구성 모두 인스턴스 단가로 보존합니다', async () => {
    const one = await registry.readInput(request)
    const eight = await registry.readInput({ ...request, itemId: 'p5.48xlarge:linux:on_demand' })
    expect(one?.kind === 'gpu_price' && one.price).toMatchObject({
      rate: '8.6',
      conditions: { gpusPerUnit: 1 },
      region: 'ap-northeast-1',
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
    })
    expect(eight?.kind === 'gpu_price' && eight.price).toMatchObject({
      rate: '68.8',
      conditions: { gpusPerUnit: 8 },
    })
    expect(eight?.kind === 'gpu_price' && eight.sourceConfiguration.gpusPerUnit).toBe(8)
  })
  it('관측·발행일을 효력일로 복제하거나 미등록 자료의 권리를 승인하지 않습니다', async () => {
    expect(await registry.readFixed(request)).toMatchObject({
      sourceRevisionId: null,
      effectivePeriod: null,
      rawBytesHash: snapshot.rawBytesHash,
      timestamps: { publishedAt: '2026-10-09T20:31:34Z', observedAt: snapshot.observedAt },
      unit: 'USD/instance-hour',
    })
    const [plan] = prepareAwsPublicGpuSources()
    expect(plan!.rights.permissions).toEqual({
      read: 'allowed',
      store: 'unconfirmed',
      process: 'unconfirmed',
      internal_report: 'unconfirmed',
      external_report: 'unconfirmed',
      redistribute: 'unconfirmed',
    })
  })
  it('선택한 고정 revision 안에서만 항목을 찾고 다른 지역·hash를 허용하지 않습니다', async () => {
    expect(
      await registry.listFixedItems({
        kind: 'gpu_price',
        revisionId: snapshot.revisionId,
        conditions: { region: 'ap-northeast-2' },
        limit: 20,
      }),
    ).toEqual([])
    expect(await registry.readInput({ ...request, revisionId: 'latest' })).toBeNull()
    await expect(
      registry.readInput({ ...request, expectedNormalizedHash: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      await registry.listFixedItems({
        kind: 'gpu_price',
        revisionId: snapshot.revisionId,
        conditions: { region: 'ap-northeast-1' },
        limit: 20,
      }),
    ).toHaveLength(2)
  })
  it('추가 scalar·다른 GPU 수·잘못된 raw rate를 strict codec에서 거부합니다', () => {
    expect(() => parseAwsGpuSnapshot({ ...snapshot, throughput: '100000' })).toThrow()
    expect(() =>
      parseAwsGpuSnapshot({
        ...snapshot,
        configurations: snapshot.configurations.map((row, index) =>
          index ? row : { ...row, gpusPerUnit: 8 },
        ),
      }),
    ).toThrow()
    expect(() =>
      parseAwsGpuSnapshot({
        ...snapshot,
        configurations: snapshot.configurations.map((row) => ({ ...row, rawRate: '-1' })),
      }),
    ).toThrow()
  })
  it('반환값을 바꾸어도 다음 조회의 고정 원본과 권리·해시는 바뀌지 않습니다', async () => {
    const plan = prepareAwsPublicGpuSources()[0]!
    const bound = new AwsPublicGpuEconomicRegistry({
      findSourceRevision: async () => '00000000-0000-4000-8000-000000008701',
    })
    const metadata = (await bound.readFixed(request))!
    const attribution = awsPublicGpuAttribution(metadata)
    const originalRestriction = plan.rights.restrictions[0]!
    const originalExclusion = attribution.excludedCostComponents[0]!
    try {
      ;(plan.rights.permissions as { process: string }).process = 'allowed'
      ;(plan.rights.restrictions as string[])[0] = 'changed'
      ;(attribution.excludedCostComponents as string[])[0] = 'changed'
      const again = prepareAwsPublicGpuSources()[0]!
      expect(again.rights.permissions.process).toBe('unconfirmed')
      expect(again.rights.restrictions[0]).toBe(originalRestriction)
      expect(
        awsPublicGpuAttribution((await bound.readFixed(request))!).excludedCostComponents[0],
      ).toBe(originalExclusion)
      const input = await bound.readInput(request)
      if (input?.kind !== 'gpu_price') throw new Error('GPU 단가가 없습니다.')
      ;(input.sourceConfiguration as { gpusPerUnit: number }).gpusPerUnit = 99
      ;(metadata.missingScope as string[]).push('changed')
      const againInput = await bound.readInput(request)
      expect(againInput?.kind === 'gpu_price' && againInput.sourceConfiguration.gpusPerUnit).toBe(1)
      expect((await bound.readFixed(request))!.missingScope).not.toContain('changed')
      expect(again.normalizedHash).toBe(metadata.normalizedHash)
    } finally {
      ;(plan.rights.permissions as { process: string }).process = 'unconfirmed'
      ;(plan.rights.restrictions as string[])[0] = originalRestriction
      ;(attribution.excludedCostComponents as string[])[0] = originalExclusion
    }
  })
})
