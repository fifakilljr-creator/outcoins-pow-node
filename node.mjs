import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {initial,accept,apply,id,network,genesis,subsidy,targetFor} from './consensus.mjs'
import {fileURLToPath} from 'node:url'

export function node(file){
 const db=new DatabaseSync(file)
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS blocks(hash TEXT PRIMARY KEY, parent TEXT, block TEXT, height INTEGER, canonical INTEGER); CREATE INDEX IF NOT EXISTS heights ON blocks(canonical,height)')
 const rows=(sql,...args)=>db.prepare(sql).all(...args)
 const get=(sql,...args)=>db.prepare(sql).get(...args)
 const run=(sql,...args)=>db.prepare(sql).run(...args)
 const at=h=>get('SELECT hash,block FROM blocks WHERE canonical=1 AND height=?',h)
 const byHash=hash=>get('SELECT * FROM blocks WHERE hash=?',hash)
 let state=initial(), pool=[]
 for(const {block} of db.prepare('SELECT block FROM blocks WHERE canonical=1 ORDER BY height').iterate())state=accept(state,JSON.parse(block))
 function pending(list){
  const coins=new Map(state.coins),result=[]
  for(const tx of list){
   if(result.length>=30||Buffer.byteLength(JSON.stringify([...result,tx]))>7500)break
   const tmp=new Map(coins)
   try{apply(tmp,tx,state.height+1)}catch{continue}
   for(const input of tx[0])coins.delete(input)
   result.push(tx)
  }
  return result
 }
 function submit(block){
  if(!Array.isArray(block)||block.length!==6||typeof block[0]!=='string'||!Number.isSafeInteger(block[1]))throw Error()
  const hash=id(block)
  if(byHash(hash))return {hash,tip:state.tip}
  if(!hash.startsWith('00000'))throw Error()
  let prev=state,branch=[],base=state.height
  if(block[0]!==state.tip){
   let parent=block[0]
   while(parent!==genesis){
    const row=byHash(parent)
    if(!row)throw Error()
    if(row.canonical){base=row.height;break}
    branch.unshift(JSON.parse(row.block))
    parent=row.parent
   }
   if(parent===genesis)base=0
   prev=initial()
   for(let h=1;h<=base;h++)prev=accept(prev,JSON.parse(at(h).block))
   for(const b of branch)prev=accept(prev,b)
  }
  const next=accept(prev,block),best=next.work>state.work
  const orphaned=best&&base<state.height?rows('SELECT block FROM blocks WHERE canonical=1 AND height>? ORDER BY height LIMIT 30',base).flatMap(r=>JSON.parse(r.block)[4]):[]
  db.exec('BEGIN IMMEDIATE')
  try{
   run('INSERT INTO blocks VALUES(?,?,?,?,?)',hash,block[0],JSON.stringify(block),next.height,+best)
   if(best&&base<state.height){
    run('UPDATE blocks SET canonical=0 WHERE canonical=1 AND height>? AND hash<>?',base,hash)
    for(const b of branch)run('UPDATE blocks SET canonical=1 WHERE hash=?',id(b))
   }
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  if(best){state=next;pool=pending([...pool,...orphaned])}
  return {hash,tip:state.tip}
 }
 function route(method,path,body){
  if(method==='GET'){
   if(path==='/status')return {network,genesis,height:state.height,tip:state.tip,supply:state.supply,work:String(state.work),target:targetFor(state).toString(16),reward:subsidy(state.height+1),pending:pool.length,median:[...state.times].sort((a,b)=>a-b)[state.times.length>>1]||0}
   if(path==='/pool')return pool
   if(path==='/recent')return rows('SELECT hash,block FROM blocks WHERE canonical=1 ORDER BY height DESC LIMIT 12').map(({hash,block})=>{const [,height,time,miner,txs]=JSON.parse(block);return {height,time,miner,hash,count:txs.length}})
   if(/^\/block\/[1-9]\d{0,8}$/.test(path))return JSON.parse(at(Number(path.slice(7)))?.block||'null')
   if(/^\/coins\/[a-f0-9]{64}$/.test(path))return [...state.coins].filter(([,c])=>c.to===path.slice(7)).slice(0,1000)
  }
  if(method==='POST'&&path==='/block')return submit(body)
  if(method==='POST'&&path==='/tx'){
   const next=pending([...pool,body])
   if(next.length!==pool.length+1)throw Error()
   pool=next
   return {id:id(body.slice(0,2))}
  }
  return null
 }
 const assets=new Map()
 for(const [name,type] of [['index.html','text/html; charset=utf-8'],['client.js','text/javascript'],['outcoins.zip','application/zip']]){
  const url=new URL(name,import.meta.url)
  if(name==='outcoins.zip'&&!process.env.SERVE_ZIP)continue
  assets.set(name==='index.html'?'/':'/'+name,[type,readFileSync(url)])
 }
 let writes=0,reads=0,epoch=0
 const server=createServer({requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Content-Type','application/json')
  const fail=n=>{res.statusCode=n;res.end('{"error":"rejected"}')}
  try{
   const sec=Math.floor(Date.now()/1000)
   if(sec!==epoch){epoch=sec;reads=writes=0}
   if(++reads>120)return fail(429)
   const {url,method}=req
   if(method==='GET'&&assets.has(url)){
    const [type,data]=assets.get(url);res.setHeader('Content-Type',type);return res.end(data)
   }
   let data=''
   if(method==='POST'){
    if(++writes>8)return fail(429)
    if(req.headers['content-type']!=='application/json')return fail(415)
    for await(const part of req){data+=part;if(data.length>8000)return fail(413)}
   }
   const result=route(method,url,data?JSON.parse(data):null)
   if(result===null)return fail(404)
   res.end(JSON.stringify(result))
  }catch{fail(400)}
 })
 server.on('close',()=>db.close())
 return server
}
if(process.argv[1]===fileURLToPath(import.meta.url))node(process.argv[2]||'chain.sqlite').listen(Number(process.env.POW_PORT||8791),'127.0.0.1')
