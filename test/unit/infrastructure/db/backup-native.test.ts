import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPostgresBackup, decryptBackup } from '@/infrastructure/db/backup'

const state = vi.hoisted(() => ({
  queries: [] as string[],
  connected: vi.fn(),
  ended: vi.fn(),
  args: [] as string[],
  env: {} as NodeJS.ProcessEnv,
  exit: 0,
  spawnError: false,
  hidden: false,
}))
vi.mock('pg', () => ({
  Client: class {
    on() {
      return this
    }
    async connect() {
      state.connected()
    }
    async end() {
      state.ended()
    }
    async query(text: string) {
      state.queries.push(text)
      return { rows: text.includes('pg_export_snapshot') ? [{ snapshot: '0001-0002-1' }] : [] }
    }
  },
}))
vi.mock('node:child_process', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    spawn: (
      _binary: string,
      args: string[],
      options: { env: NodeJS.ProcessEnv; windowsHide: boolean },
    ) => {
      state.args = args
      state.env = options.env
      state.hidden = options.windowsHide
      const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn() })
      queueMicrotask(() => {
        if (state.spawnError) child.emit('error', new Error('시험 비밀 값이 포함된 내부 오류'))
        else {
          child.stdout.emit('data', Buffer.from('SELECT 1;'))
          child.emit('close', state.exit)
        }
      })
      return child
    },
  }
})

const passphrase = 'local backup test passphrase only 2026'
describe('네이티브 백업의 읽기 전용 연결과 비밀 값 전달', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.queries = []
    state.exit = 0
    state.spawnError = false
  })
  it('같은 읽기 스냅숏을 공유하고, 비밀번호는 명령 인자에 포함하지 않는다', async () => {
    const archive = await createPostgresBackup(
      'postgresql://test:test%3Apassword@localhost/postgres?sslmode=disable',
      passphrase,
    )
    expect(state.queries).toContain('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    expect(state.queries).toContain('COMMIT')
    expect(state.args).toContain('--snapshot=0001-0002-1')
    expect(state.args.join(' ')).not.toMatch(/postgresql:|test:password/)
    expect(state.env).toMatchObject({
      PGUSER: 'test',
      PGPASSWORD: 'test:password',
      PGDATABASE: 'postgres',
      PGSSLMODE: 'disable',
    })
    expect(state.hidden).toBe(true)
    expect(state.ended).toHaveBeenCalledOnce()
    expect(decryptBackup(archive, passphrase).sql).toBe('SELECT 1;')
  })
  it.each(['exit', 'spawn'] as const)(
    '%s 오류 때 연결을 닫고, 원문 오류를 전달하지 않는다',
    async (failure) => {
      state.exit = failure === 'exit' ? 1 : 0
      state.spawnError = failure === 'spawn'
      await expect(
        createPostgresBackup(
          'postgresql://test:fixture@localhost/postgres?sslmode=disable',
          passphrase,
        ),
      ).rejects.toThrow(/pg_dump/)
      expect(state.queries).not.toContain('COMMIT')
      expect(state.ended).toHaveBeenCalledOnce()
    },
  )
  it('연결 풀 주소와 잘못된 주소는 접속 전에 거부한다', async () => {
    for (const url of [
      'invalid',
      'postgresql://test:fixture@ep-test-pooler.ap-southeast-1.aws.neon.tech/db',
    ])
      await expect(createPostgresBackup(url, passphrase)).rejects.toThrow(/BACKUP_DATABASE_URL/)
    expect(state.connected).not.toHaveBeenCalled()
  })
})
