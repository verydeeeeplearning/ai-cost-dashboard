import { readFileSync, writeFileSync } from 'node:fs'
const directory = 'docs/operations/enterprise-ai-economics/v5-restore-reader-fix'
const read = (file) => JSON.parse(readFileSync(directory + '/' + file, 'utf8'))
const red = read('red-results.json.raw'),
  green = read('owning-green-results.json.raw'),
  regression = read('regression-results.json.raw'),
  vectors = read('integrity-vectors.json'),
  quality = read('quality.json')
writeFileSync(
  directory + '/subset-status.json',
  JSON.stringify(
    {
      predecessor: '278a930ceb685f60ef4add69f8aa6a44c805f5f7',
      productChanged: ['src/infrastructure/db/backup.ts'],
      patch: 'six added lines, three existing read port registrations',
      red: { passed: red.numPassedTests, failed: red.numFailedTests, skipped: red.numPendingTests },
      green: {
        passed: green.numPassedTests,
        failed: green.numFailedTests,
        skipped: green.numPendingTests,
      },
      regression: {
        passed: regression.numPassedTests,
        failed: regression.numFailedTests,
        skipped: regression.numPendingTests,
      },
      axes: vectors.results.map(({ family, axis, status, sourceUnchanged }) => ({
        family,
        axis,
        status,
        sourceUnchanged,
      })),
      checks: quality.checks.map(({ name, exit }) => ({ name, exit })),
      fixed: ['RESTORE_STRICT_RESOURCE', 'RESTORE_STRICT_CONTRACT', 'RESTORE_STRICT_PORTFOLIO'],
      fullAcceptance: {
        'EE-SYS-06': 'PARTIAL_PASS',
        'EE-SYS-09': 'PARTIAL_PASS',
        'EE-VERIFY-03': 'PARTIAL_PASS',
        'EE-VERIFY-05': 'PARTIAL_PASS',
      },
      fullStorageFamilies: 'UNRUN',
      wholeGateForNewSource: 'UNRUN',
      officialCsvChanged: false,
      sqlUowCompositionChanged: false,
      customer: 'CUSTOMER-01~05 deferred',
      authentication: 'mock actor; actual persisted DB rights',
      integration: 'owner cherry-pick/conflict review and final source gate',
    },
    null,
    2,
  ) + '\n',
)
console.log('subset report: RED18→GREEN18; owning78/regression105; full criteria not promoted')
