// 원 YAML bytes를 바꾸지 않고 숫자·날짜 원문을 고정 JSON 시험 자료로 옮깁니다.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import yaml from '../../../../node_modules/.pnpm/js-yaml@4.3.2/node_modules/js-yaml/index.js'
import { fileURLToPath } from 'node:url'
const fixtureDirectory = path.dirname(fileURLToPath(import.meta.url))
const schema = yaml.DEFAULT_SCHEMA.extend({ implicit: [
  new yaml.Type('tag:yaml.org,2002:float', {
    kind: 'scalar', resolve: yaml.types.float.resolve, construct: (value) => value,
  }),
  new yaml.Type('tag:yaml.org,2002:timestamp', {
    kind: 'scalar', resolve: yaml.types.timestamp.resolve, construct: (value) => value,
  }),
] })
for (const version of ['1_0', '1_1']) {
  const name = 'benchmark_results_' + version
  const source = yaml.load(fs.readFileSync(path.join(fixtureDirectory, name + '.yaml'), 'utf8'), { schema })
  const body = JSON.stringify({ benchmark_name: source.benchmark_name, long_tasks_version: source.long_tasks_version, results: source.results }, null, 2) + '\n'
  fs.writeFileSync(path.join(fixtureDirectory, name + '.scalars.json'), body, { flag: 'wx' })
  process.stdout.write(JSON.stringify({ file: name + '.scalars.json', models: Object.keys(source.results).length, bytes: Buffer.byteLength(body), sha256: crypto.createHash('sha256').update(body).digest('hex') }) + '\n')
}
