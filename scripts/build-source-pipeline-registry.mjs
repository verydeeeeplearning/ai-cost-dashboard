import { readFile, writeFile } from 'node:fs/promises'
const input = 'docs/research/PUBLIC_DATA_enterprise-ai-economics.md'
const text = await readFile(input, 'utf8')
const entries = text
  .split(/\r?\n/)
  .filter((line) => /^\| [OSLFE CQT]\d{2}\s/.test(line))
  .map((line) => {
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    const id = cells[0].match(/^[A-Z]\d{2}/)[0]
    const urls = [...cells[0].matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((match) => match[1])
    return {
      id,
      name: cells[0]
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .slice(4)
        .trim(),
      urls,
      fieldsAndAccess: cells[1],
      verificationAndRights: cells[2],
      consumers: cells[3],
      evidence: input,
    }
  })
if (entries.length !== 57 || new Set(entries.map((row) => row.id)).size !== 57)
  throw new Error(`출처군 수 불일치: ${entries.length}`)
await writeFile(
  'src/infrastructure/reference-data/source-research-registry.json',
  JSON.stringify(entries, null, 2) + '\n',
)
console.log(`등록한 조사 출처군 ${entries.length}개`)
