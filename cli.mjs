import {createPrivateKey,generateKeyPairSync} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {id,pub,network,spend,initial,accept,targetFor,unit} from './consensus.mjs'
const [cmd,arg,amount]=process.argv.slice(2)
const url=process.env.OUT_NODE||'https://outcoins.bstudiocorp.site/pow'
const file=process.env.OUT_KEY||'outcoins-wallet.dpapi'
async function call(path,value,host=url){
 const r=await fetch(host+path,{redirect:'error',signal:AbortSignal.timeout(15000),...(value?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}:{})})
 if(!r.ok)throw Error(path+' HTTP '+r.status)
 return r.json()
}
function protect(mode,data){
 if(process.platform!=='win32')throw Error('Windows requis pour DPAPI')
 const script='Add-Type -AssemblyName System.Security; $a=[Convert]::FromBase64String([Console]::ReadLine()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::'+mode+'($a,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))'
 const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:data.toString('base64')+'\n',encoding:'utf8',windowsHide:true})
 if(r.status||!r.stdout.trim())throw Error('DPAPI')
 return Buffer.from(r.stdout.trim(),'base64')
}
function wallet(){return createPrivateKey({key:protect('Unprotect',readFileSync(file)),format:'der',type:'pkcs8'})}
async function status(host=url){
 const info=await call('/status',null,host)
 if(info.network!==network)throw Error('Réseau incorrect')
 return info
}
async function sync(host=url){
 const info=await status(host)
 let state=initial()
 const blocks=[]
 for(let i=1;i<=info.height;i++){
  const block=await call('/block/'+i,null,host)
  state=accept(state,block)
  blocks.push(block)
  if(i%40===0)await wait(600)
 }
 if(state.tip!==info.tip)throw Error('Chaîne modifiée pendant la lecture')
 return {state,blocks}
}
async function relay(peer){
 const local=await sync(),other=await sync(peer)
 const pull=other.state.work>local.state.work
 if(other.state.work!==local.state.work){
  const [src,dest]=pull?[other,local]:[local,other]
  let i=0
  while(i<dest.blocks.length&&i<src.blocks.length&&id(src.blocks[i])===id(dest.blocks[i]))i++
  for(const block of src.blocks.slice(i)){await call('/block',block,pull?url:peer);await wait(250)}
 }
 for(const [a,b] of [[peer,url],[url,peer]]){
  const txs=await call('/pool',null,a)
  const seen=new Set((await call('/pool',null,b)).map(id))
  for(const tx of txs)if(!seen.has(id(tx))){await call('/tx',tx,b).catch(()=>{});await wait(250)}
 }
}
async function mine(address){
 if(!/^[a-f0-9]{64}$/.test(address))throw Error('Adresse invalide')
 const info=await status(),pool=await call('/pool'),target=BigInt('0x'+info.target)
 if(target>targetFor(initial()))throw Error('Cible invalide')
 const start=Date.now(),block=[info.tip,info.height+1,Math.max(Math.floor(start/1000),info.median+1),address,pool,Math.floor(Math.random()*1e12)]
 while(Date.now()-start<15000){
  for(let i=0;i<500;i++,block[5]++){
   if(BigInt('0x'+id(block))<=target){
    const r=await call('/block',block)
    console.log('Bloc',block[1],r.hash,r.tip===r.hash?'retenu':'branche secondaire')
    return true
   }
  }
  await wait(Number(process.env.OUT_PAUSE_MS||20))
 }
 return false
}
if(cmd==='create'){
 const {privateKey}=generateKeyPairSync('ed25519')
 writeFileSync(file,protect('Protect',privateKey.export({format:'der',type:'pkcs8'})),{flag:'wx'})
 console.log(pub(privateKey))
}else if(cmd==='address')console.log(pub(wallet()))
else if(cmd==='verify'){
 const {state}=await sync()
 console.log(network,state.height,state.tip,state.supply/unit)
}else if(cmd==='mine'||cmd==='once'){
 const address=arg||pub(wallet())
 for(;;){
  try{if(await mine(address)&&cmd==='once')break}
  catch(e){if(cmd==='once')throw e;console.error(e.message);await wait(15000)}
 }
}else if(cmd==='peer'){
 if(!arg||!/^https:\/\//.test(arg))throw Error('URL HTTPS du pair requise')
 for(;;){try{await relay(arg)}catch(e){console.error(e.message)}await wait(30000)}
}else if(cmd==='balance'||cmd==='send'){
 const key=wallet(),me=pub(key),{state}=await sync()
 const coins=[...state.coins].filter(([,c])=>c.to===me&&c.unlock<=state.height+1)
 if(cmd==='balance')console.log(me,coins.reduce((a,[,c])=>a+c.value,0)/unit)
 else{
  if(!/^[0-9a-f]{64}$/.test(arg)||!/^\d{1,8}([.]\d{1,8})?$/.test(amount))throw Error('Adresse ou montant invalide')
  const [w,f='']=amount.split('.'),q=Number(w)*unit+Number(f.padEnd(8,'0'))
  const inputs=[]
  let total=0
  for(const [ref,c] of coins.sort((a,b)=>b[1].value-a[1].value)){
   inputs.push(ref);total+=c.value
   if(total>=q)break
  }
  if(!q||total<q||inputs.length>30)throw Error('Solde disponible insuffisant ou trop de sorties')
  const outputs=[[arg,q]]
  if(total>q)outputs.push([me,total-q])
  console.log(await call('/tx',spend(inputs.map(()=>key),inputs,outputs)))
 }
}else console.log('create | address | balance | send ADRESSE MONTANT | verify | mine [ADRESSE] | once [ADRESSE] | peer URL')
