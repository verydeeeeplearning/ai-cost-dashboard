import { expect, it } from 'vitest'
import {
  AwsPriceListGpuRegistry,
  prepareAwsPriceListGpuSource,
} from '@/infrastructure/enterprise/aws-price-list-gpu-registry'
import { prepareAwsPublicGpuSources } from '@/infrastructure/enterprise/aws-public-gpu-economic-registry'
import snapshot from '@/infrastructure/reference-data/public-economic/aws-ec2-price-list-tokyo-20261009203134.json'
import { awsPriceListGpuSchema } from '@/infrastructure/persistence/aws-price-list-gpu-schema'

it('공식 PriceList의 Used OnDemand 인스턴스와 GPU 수를 고정하고 원래 웹 자료 권리를 보존합니다', async () => {
  const reader = new AwsPriceListGpuRegistry({ findSourceRevision: async () => null })
  const one = await reader.readInput({
    kind: 'gpu_price',
    revisionId: 'aws-ec2-price-list-tokyo-20261009203134',
    itemId: 'p5.4xlarge:linux:on_demand',
  })
  const eight = await reader.readInput({
    kind: 'gpu_price',
    revisionId: 'aws-ec2-price-list-tokyo-20261009203134',
    itemId: 'p5.48xlarge:linux:on_demand',
  })
  expect(one?.kind === 'gpu_price' && one.price).toMatchObject({
    rate: '8.6',
    conditions: { gpusPerUnit: 1 },
  })
  expect(eight?.kind === 'gpu_price' && eight.price).toMatchObject({
    rate: '68.8',
    conditions: { gpusPerUnit: 8 },
  })
  expect(prepareAwsPriceListGpuSource().rights.permissions).toMatchObject({
    store: 'allowed',
    process: 'allowed',
    internal_report: 'allowed',
    redistribute: 'unconfirmed',
  })
  expect(prepareAwsPublicGpuSources()[0]!.rights.permissions.process).toBe('unconfirmed')
})

it('예약 용량의0원 행과 다른SKU·rateCode의 결합을 거절합니다', () => {
  const reserved = structuredClone(snapshot)
  reserved.configurations[0]!.marketOption = 'CapacityBlock'
  expect(() => awsPriceListGpuSchema.parse(reserved)).toThrow()
  const zero = structuredClone(snapshot)
  zero.configurations[0]!.rawRate = '0'
  expect(() => awsPriceListGpuSchema.parse(zero)).toThrow()
  const foreign = structuredClone(snapshot)
  foreign.configurations[0]!.sku = 'Q3VTGZX4R836SBCB'
  expect(() => awsPriceListGpuSchema.parse(foreign)).toThrow()
})
