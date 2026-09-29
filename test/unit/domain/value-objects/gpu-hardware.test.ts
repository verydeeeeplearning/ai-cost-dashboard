import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  createHardwareCatalog,
  normalizeHardwareKey,
  type GpuHardwareProps,
} from '@/domain/value-objects/gpu-hardware'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const ITEMS: readonly GpuHardwareProps[] = [
  { id: 'a100', vendor: 'nvidia', name: 'A100', memoryGb: d('80'), rentalUnits: [d('1'), d('8')] },
  { id: 'h100', vendor: 'nvidia', name: 'H100', memoryGb: d('80'), rentalUnits: [d('1'), d('8')] },
  { id: 'h200', vendor: 'nvidia', name: 'H200', memoryGb: d('141'), rentalUnits: [d('8')] },
  {
    id: 'gb200',
    vendor: 'nvidia',
    name: 'GB200 NVL72',
    memoryGb: d('186'),
    rentalUnits: [d('4'), d('72')],
  },
  { id: 'mi355x', vendor: 'amd', name: 'MI355X', memoryGb: d('288'), rentalUnits: [d('8')] },
]

describe('normalizeHardwareKey', () => {
  it.each([
    ['h200_sxm', 'h200'],
    ['H100', 'h100'],
    ['mi355x_atom_mtp', 'mi355x'],
    ['gb200_dynamo-sglang', 'gb200'],
    [' b200 ', 'b200'],
  ])('%s를 기본 키 %s로 정규화한다', (raw, expected) => {
    expect(normalizeHardwareKey(raw)).toBe(expected)
  })

  it('빈 키는 거부한다', () => {
    expect(captureError(() => normalizeHardwareKey(' _sxm'))).toBeInstanceOf(InvalidInputError)
  })
})

describe('createHardwareCatalog', () => {
  it('접미사가 있는 키도 기본 키의 하드웨어로 찾고, 공급사·이름·메모리·임대 단위를 반환한다', () => {
    // Arrange
    const catalog = createHardwareCatalog(ITEMS)

    // Act
    const h200 = catalog.require('h200_sxm')

    // Assert
    expect(h200).toMatchObject({ id: 'h200', vendor: 'nvidia', name: 'H200' })
    expect(h200.memoryGb.toString()).toBe('141')
    expect(h200.rentalUnits.map(String)).toEqual(['8'])
    expect(Object.isFrozen(h200)).toBe(true)
    expect(catalog.list().map(({ id }) => id)).toEqual(['a100', 'h100', 'h200', 'gb200', 'mi355x'])
  })

  it('목록에 없는 키는 찾지 못하고, require는 입력 오류로 거부한다', () => {
    // Arrange
    const catalog = createHardwareCatalog(ITEMS)

    // Act
    const error = captureError(() => catalog.require('tpu7'))

    // Assert
    expect(catalog.find('tpu7')).toBeUndefined()
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).message).toContain('tpu7')
  })

  it('같은 기본 키가 두 번 있거나, 공급사가 목록 밖이거나, 임대 단위가 양의 정수가 아니면, 거부한다', () => {
    const [first] = ITEMS
    if (first === undefined) throw new Error('목록이 비었다')
    expect(
      captureError(() => createHardwareCatalog([first, { ...first, id: 'A100_sxm' }])),
    ).toBeInstanceOf(InvalidInputError)
    expect(
      captureError(() =>
        createHardwareCatalog([{ ...first, vendor: 'intel' as GpuHardwareProps['vendor'] }]),
      ),
    ).toBeInstanceOf(InvalidInputError)
    expect(
      captureError(() => createHardwareCatalog([{ ...first, rentalUnits: [d('1.5')] }])),
    ).toBeInstanceOf(InvalidInputError)
    expect(
      captureError(() => createHardwareCatalog([{ ...first, rentalUnits: [] }])),
    ).toBeInstanceOf(InvalidInputError)
  })
})
