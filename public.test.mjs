import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {node} from './node.mjs'
import {subsidy,accept,initial,id} from './consensus.mjs'
const block=JSON.parse(readFileSync(new URL('./first.json',import.meta.url)))
test('public network issuance and proof',()=>{
 assert.equal(subsidy(210000),5000000000)
 assert.equal(subsidy(210001),2500000000)
 assert.equal(accept(initial(),block).tip,id(block))
 assert.throws(()=>accept(initial(),[...block.slice(0,5),0]),/proof/)
})
test('submit block, reject invalid spend, persist and verify on restart',async()=>{
 const file=join(mkdtempSync(join(tmpdir(),'out-pow-')),'db.sqlite')
 for(const height of [0,1]){
  const n=node(file).listen(0,'127.0.0.1')
  await once(n,'listening')
  try{
   const api=(path,data)=>fetch('http://127.0.0.1:'+n.address().port+'/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
   assert.equal((await (await api('status')).json()).height,height)
   assert.equal((await api('block',block)).status,200)
   assert.deepEqual(await (await api('block/1')).json(),block)
   assert.equal((await api('tx',[[id(block)+':reward'],[[block[3],42]],['a'.repeat(128)]])).status,400)
   assert.equal((await api('block',[0])).status,400)
   assert.equal((await api('wallet')).status,404)
   assert.equal((await (await api('status')).json()).supply,5000000000)
  }finally{n.close();await once(n,'close')}
 }
})

