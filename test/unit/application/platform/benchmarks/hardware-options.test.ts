import { describe, expect, it } from 'vitest'
import { defaultRentalUnit } from '@/domain/services/gpu-price-selection'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  AWS_GPU_INSTANCES,
  AZURE_GPU_SKUS,
  INFERENCEX_HARDWARE,
} from '@/infrastructure/ingestion/source-registry'
import {
  createBundledBenchmarkRepository,
  createBundledGpuPriceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'

/** 측정 곡선이 없는 추정 처리량 하드웨어다. 기준정보 대안(A100)이며, 비교 화면은 임대 단위 1개와 8개를 사용한다. */
const ESTIMATE_HARDWARE = { id: 'a100', rentalUnits: ['1', '8'] }

async function catalog() {
  const snapshot = await createBundledBenchmarkRepository().getSnapshot()
  const hardware = [
    ...snapshot.hardware.map(({ id, vendor, memoryGb, rentalUnits }) => ({
      id,
      vendor,
      memoryGb,
      rentalUnits: rentalUnits.map((unit) => unit.toString()),
    })),
    { ...ESTIMATE_HARDWARE, vendor: 'nvidia', memoryGb: Decimal.fromInteger(80) },
  ]
  return { snapshot, hardware, byId: new Map(hardware.map((item) => [item.id, item])) }
}

describe('GPU 하드웨어·모델 대응과 가격의 분리(2C 5-5, Test 5.10)', () => {
  it('수집 대상 GPU 10종은 하드웨어 목록에 공급업체·메모리·임대 단위와 함께 있고, 목록에 없는 MI350X는 곡선에서 제외한다', async () => {
    // Arrange
    const { byId } = await catalog()

    // Act
    const missing = INFERENCEX_HARDWARE.filter((id) => !byId.has(id))
    const listed = INFERENCEX_HARDWARE.filter((id) => byId.has(id)).map((id) => byId.get(id)!)

    // Assert
    expect(missing).toEqual(['mi350x'])
    for (const item of listed) {
      expect(item.vendor).toBe(item.id.startsWith('mi') ? 'amd' : 'nvidia')
      expect(item.memoryGb.compare(Decimal.ZERO)).toBeGreaterThan(0)
      expect(item.rentalUnits.length).toBeGreaterThan(0)
    }
    // GB200·GB300은 NVL 랙 구성이므로 임대 단위가 4개(트레이)와 72개(랙)이다.
    expect(byId.get('gb200')?.rentalUnits).toEqual(['4', '72'])
  })

  it('수집하는 클라우드 GPU SKU는 공개 사양의 GPU 수가 하드웨어의 물리 임대 단위와 같다', async () => {
    // Arrange
    const { byId } = await catalog()
    const skus = [
      ...AWS_GPU_INSTANCES.map(({ instanceType, hardwareId, gpusPerUnit }) => ({
        sku: instanceType,
        hardwareId,
        gpusPerUnit,
      })),
      ...AZURE_GPU_SKUS.map(({ armSkuName, hardwareId, gpusPerUnit }) => ({
        sku: armSkuName,
        hardwareId,
        gpusPerUnit,
      })),
    ]

    // Act
    const mismatched = skus.filter(
      ({ hardwareId, gpusPerUnit }) =>
        !byId.get(hardwareId)?.rentalUnits.includes(String(gpusPerUnit)),
    )

    // Assert
    expect(mismatched).toEqual([])
  })

  it('GPU 가격은 GPU 1개 시간당 가격이고, 가격 항목의 GPU 수보다 작은 물리 임대 단위로 산정하지 않는다', async () => {
    // Arrange
    const { byId } = await catalog()
    const { entries } = await createBundledGpuPriceRepository().getCatalog()

    // Act
    const unknown = entries.filter(({ hardwareId }) => !byId.has(hardwareId))
    const units = entries.map((entry) => ({
      entry,
      unit: defaultRentalUnit(
        byId.get(entry.hardwareId)!.rentalUnits.map(Decimal.parse),
        entry.gpusPerUnit,
      ),
    }))

    // Assert
    expect(unknown).toEqual([])
    for (const { entry, unit } of units) {
      expect(unit.compare(entry.gpusPerUnit)).toBeGreaterThanOrEqual(0)
    }
    // GB200의 GPU 1개 가격은 GPU 4개 트레이 단위로 임대한다.
    const gb200 = units.find(
      ({ entry }) => entry.hardwareId === 'gb200' && entry.gpusPerUnit.equals(Decimal.ONE),
    )
    expect(gb200?.unit.toString()).toBe('4')
  })
})
