const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const root = process.cwd()
const results = []
function visitDir(directory) {
  for (const item of fs.readdirSync(directory, {withFileTypes:true})) {
    if (item.name.startsWith('.')) continue
    const file = path.join(directory, item.name)
    if (item.isDirectory()) visitDir(file)
    else if (file.endsWith('.tsx')) {
      const source = ts.createSourceFile(file, fs.readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
      function visit(node) {
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(source)==='ScreenAction') {
          const attrs = node.attributes.properties
          const unavailable = attrs.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='unavailable')
          if (unavailable && !attrs.some(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='unavailableReason')) results.push({file:path.relative(root,file).replaceAll('\\','/'),line:source.getLineAndCharacterOfPosition(node.pos).line+1,condition:unavailable.initializer?.getText(source)})
        }
        ts.forEachChild(node,visit)
      }
      visit(source)
    }
  }
}
visitDir(path.join(root,'src/app'))
visitDir(path.join(root,'src/presentation'))
const out=path.join(__dirname,'action-callers-unclassified.json')
fs.writeFileSync(out,JSON.stringify(results,null,2))
console.log(JSON.stringify({count:results.length,files:[...new Set(results.map(x=>x.file))],output:out}))
