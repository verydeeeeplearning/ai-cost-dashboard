import assert from 'node:assert/strict'
import {serialize,deserialize} from 'node:v8'
const source=serialize({payload:Buffer.from([0,255])})
const first=deserialize(Buffer.from(source)), second=deserialize(Buffer.from(source))
assert.equal(first.payload.buffer,second.payload.buffer)
new Uint8Array(first.payload.buffer)[second.payload.byteOffset]=99
assert.equal(second.payload[0],99)
const a=deserialize(new Uint8Array(source)), b=deserialize(new Uint8Array(source))
assert.notEqual(a.payload.buffer,b.payload.buffer)
assert.ok(Buffer.isBuffer(a.payload)&&Buffer.isBuffer(b.payload))
new Uint8Array(a.payload.buffer).fill(0)
assert.equal(b.payload[0],0)
assert.equal(b.payload[1],255)
console.log(JSON.stringify({node:process.version,bufferFromBackingShared:true,crossReturnMutation:99,dedicatedUint8ArrayIsolated:true,bufferTypePreserved:true,sourceIsSynthetic:true}))
