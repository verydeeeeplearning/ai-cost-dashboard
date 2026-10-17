import assert from 'node:assert/strict'
import test from 'node:test'
import { clientBundleViolationNames } from '../../../scripts/check-client-bundle.mjs'

const sdk = (interop = false, extra = '') => {
  const owner = interop ? 'p.default' : 'p'
  return `(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[1],{123:(e,t,r)=>{
    "use strict";var p=r(456);
    ${['CLERK_API_VERSION', 'CLERK_SECRET_KEY', 'CLERK_MACHINE_SECRET_KEY', 'CLERK_ENCRYPTION_KEY', 'NEXT_PUBLIC_CLERK_JS_URL', 'NEXT_PUBLIC_CLERK_KEYLESS_DISABLED'].map((name) => `${owner}.env.${name}`).join(',')};
    const metadata={name:"@clerk/nextjs",version:"7.9.7",environment:"production"};
    r.d(t,{metadata:()=>metadata});${extra}
  }}]);`
}

test('검증한 SDK constants 모듈의 두 process 출력형만 허용합니다', () => {
  assert.deepEqual(clientBundleViolationNames(sdk()), [])
  assert.deepEqual(clientBundleViolationNames(sdk(true)), [])
})
test('앱·서버 import의 동일 이름과 별칭은 SDK 예외로 숨기지 않습니다', () => {
  for (const source of [
    'process.env.CLERK_SECRET_KEY',
    'p.env.CLERK_SECRET_KEY',
    'p.default.env.CLERK_SECRET_KEY',
    'import { value } from "./server"; value.env.CLERK_SECRET_KEY',
  ])
    assert.deepEqual(clientBundleViolationNames(source), ['CLERK_SECRET_KEY'])
})
test('앱 Client Component의 SDK 모양·별칭·문자열도 금지합니다', () => {
  for (const source of [
    sdk(),
    '"use client";import p from "process";p.env.CLERK_SECRET_KEY',
    '"use client";const name="CLERK_SECRET_KEY"',
  ])
    assert.deepEqual(clientBundleViolationNames(source, [], true), ['CLERK_SECRET_KEY'])
})
test('무관한 문자열과 SDK metadata만 흉내 낸 모듈은 거부합니다', () => {
  assert.deepEqual(clientBundleViolationNames('const name="CLERK_SECRET_KEY"'), [
    'CLERK_SECRET_KEY',
  ])
  assert.deepEqual(
    clientBundleViolationNames(
      '({123:(e,t,r)=>{var p=r(1);p.env.CLERK_SECRET_KEY;const m={name:"@clerk/nextjs",version:"7.9.7"}}})',
    ),
    ['CLERK_SECRET_KEY'],
  )
  assert.deepEqual(clientBundleViolationNames(sdk().replace('7.9.7', '7.9.8')), [
    'CLERK_SECRET_KEY',
  ])
  assert.deepEqual(
    clientBundleViolationNames(
      sdk().replace('p.env.CLERK_SECRET_KEY,', '(t.secret=p.env.CLERK_SECRET_KEY),'),
    ),
    ['CLERK_SECRET_KEY'],
  )
})
test('SDK 안팎의 두 번째 같은 이름은 단일 참조 예외를 받지 않습니다', () => {
  assert.deepEqual(clientBundleViolationNames(sdk(false, 'p.env.CLERK_SECRET_KEY;')), [
    'CLERK_SECRET_KEY',
  ])
  assert.deepEqual(clientBundleViolationNames(sdk() + ';"CLERK_SECRET_KEY"'), ['CLERK_SECRET_KEY'])
})
test('SDK 참조와 함께 있어도 다른 금지 이름과 실제 합성 비밀 값은 거부합니다', () => {
  assert.deepEqual(clientBundleViolationNames(sdk(false, 'p.env.DATABASE_URL;')), [
    'CLERK_SECRET_KEY',
    'DATABASE_URL',
  ])
  const secret = 'synthetic-secret-never-real-0123456789'
  assert.deepEqual(clientBundleViolationNames(sdk() + `;"${secret}"`, [secret]), ['서버 비밀 값'])
})
test('환경과 무관한 로컬 const의 브라우저 저장 키 namespace는 허용합니다', () => {
  const source =
    '"use client";const BACKUP_PREFIX="ai-cost-dashboard:conflict-backup:";function read(id){return sessionStorage.getItem(BACKUP_PREFIX+id)};function clear(id){sessionStorage.removeItem(BACKUP_PREFIX+id)}'
  assert.deepEqual(clientBundleViolationNames(source, [], true), [])
})
test('로컬 키와 이름이 같아도 env·private import·문자열·shadow 입력은 거부합니다', () => {
  const local = '"use client";const BACKUP_PREFIX="ai-cost-dashboard:conflict-backup:";'
  for (const source of [
    local + 'process.env.BACKUP_PREFIX',
    local + 'import p from "process";p.env.BACKUP_PREFIX',
    local + 'const leaked="BACKUP_PREFIX"',
    '"use client";import {BACKUP_PREFIX} from "./server-backup";sessionStorage.getItem(BACKUP_PREFIX)',
    local + 'function read(BACKUP_PREFIX){return BACKUP_PREFIX}',
    '"use client";const BACKUP_PREFIX=process.env.BACKUP_PREFIX;sessionStorage.getItem(BACKUP_PREFIX)',
  ])
    assert.deepEqual(clientBundleViolationNames(source, [], true), ['BACKUP_PREFIX'])
})
test('로컬 namespace와 동명인 private import의 별칭 propertyName을 숨기지 않습니다', () => {
  const source =
    '"use client";const BACKUP_DATABASE_URL="ai-cost-dashboard:conflict-backup:";import {BACKUP_DATABASE_URL as leaked} from "./server-backup";fetch("/x",{body:leaked})'
  assert.deepEqual(clientBundleViolationNames(source, [], true), ['BACKUP_DATABASE_URL'])
})
test('로컬 namespace와 동명인 process.env 구조분해의 별칭 propertyName을 숨기지 않습니다', () => {
  const source =
    '"use client";const BACKUP_DATABASE_URL="ai-cost-dashboard:conflict-backup:";const {BACKUP_DATABASE_URL:leaked}=process.env;fetch("/x",{body:leaked})'
  assert.deepEqual(clientBundleViolationNames(source, [], true), ['BACKUP_DATABASE_URL'])
})
