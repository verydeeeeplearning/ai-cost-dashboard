import { lstatSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { enterpriseTestStorageBytes } from '../../test/support/enterprise-test-storage-budget.mjs'

const directory = resolve(process.argv[2])
const start = performance.now()
const asyncBytes = await enterpriseTestStorageBytes(directory)
const asyncMs = performance.now() - start
const work = [directory]
let syncBytes = 0
const syncStart = performance.now()
while (work.length) {
  const path = work.pop()
  let info
  try { info = lstatSync(path) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
  if (info.isSymbolicLink()) throw new Error('TEST_STORAGE_LINK')
  if (info.isDirectory()) for (const name of readdirSync(path)) work.push(join(path, name))
  else syncBytes += info.size
}
console.log(JSON.stringify({ directory, asyncBytes, syncBytes, equal: asyncBytes === syncBytes,
  asyncMs, syncMs: performance.now() - syncStart }))
