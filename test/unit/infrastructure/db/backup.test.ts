import { describe, expect, it } from 'vitest'
import { encryptBackup, decryptBackup } from '@/infrastructure/db/backup'

const passphrase = 'local backup test passphrase only 2026'
const payload = {
  version: 1 as const,
  createdAt: '2026-09-28T00:00:00.000Z',
  sql: 'SELECT 1;',
  snapshot: { tables: [], constraintsHash: 'a'.repeat(64) },
}

describe('백업 인증 암호화', () => {
  it('같은 내용도 서로 다른 암호화 파일로 만들고, 올바른 암호만 복호화한다', () => {
    const first = encryptBackup(payload, passphrase),
      second = encryptBackup(payload, passphrase)
    expect(first.equals(second)).toBe(false)
    expect(first.includes(Buffer.from(payload.sql))).toBe(false)
    expect(decryptBackup(first, passphrase)).toEqual(payload)
    expect(() => decryptBackup(first, 'different local test passphrase')).toThrow()
  })
  it('변조·잘못된 형식·짧은 암호를 거부한다', () => {
    const file = encryptBackup(payload, passphrase)
    file[file.length - 1] = file[file.length - 1]! ^ 1
    expect(() => decryptBackup(file, passphrase)).toThrow()
    expect(() => decryptBackup(Buffer.from('invalid'), passphrase)).toThrow()
    expect(() => encryptBackup(payload, 'short')).toThrow()
  })
})
