import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

process.loadEnvFile('.env.platform.local')
const secret = process.env.CLERK_SECRET_KEY,
  publishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
assert.ok(secret?.startsWith('sk_test_') && publishable?.startsWith('pk_test_'))
const require = createRequire(import.meta.url),
  testingRequire = createRequire(require.resolve('@clerk/testing/playwright')),
  { createClerkClient } = testingRequire('@clerk/backend'),
  client = createClerkClient({ secretKey: secret, publishableKey: publishable }),
  rows = []
for (const role of ['ADMIN', 'EDITOR', 'APPROVER', 'VIEWER', 'OTHER_EDITOR']) {
  const email = process.env[`PLATFORM_TEST_${role}_EMAIL`]
  assert.equal(
    email,
    `aicost-20261017-${role.toLowerCase().replaceAll('_', '-')}+clerk_test@example.com`,
  )
  const found = await client.users.getUserList({ emailAddress: [email] })
  assert.ok(found.data.length <= 1)
  const user =
    found.data[0] ??
    (await client.users.createUser({
      emailAddress: [email],
      password: randomBytes(32).toString('base64url') + 'aA1!',
      firstName: '검증',
      lastName: role,
      privateMetadata: { purpose: 'ai-cost-dashboard-platform-e2e', createdFor: '2026-10-17' },
    }))
  assert.ok(user.emailAddresses.some((address) => address.emailAddress === email))
  rows.push({ role, email, userId: user.id, created: found.data.length === 0 })
  console.log('CLERK_TEST_USER_READY', role)
}
await writeFile(
  'docs/operations/customer-presentation-scenarios/remediation-20261017/clerk-test-users.json',
  JSON.stringify(
    {
      environment: 'Clerk development; synthetic reserved test addresses',
      rows,
      secretsPrinted: false,
      remoteVercelConfigurationChanged: false,
      createdAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
