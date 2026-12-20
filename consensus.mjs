import {createHash,createPublicKey,sign,verify} from 'node:crypto'

export const network='OUTCOINS-POW-1', unit=100000000, cap=21000000*unit
const bytes=x=>Buffer.from(JSON.stringify(x))
const hash=x=>createHash('sha256').update(x).digest()
export const id=x=>hash(hash(bytes([network,x]))).toString('hex')
const max=(1n<<256n)-1n, limit=max>>22n
const check=(condition,msg)=>{if(!condition)throw Error(msg)}
const natural=x=>Number.isSafeInteger(x)&&x>=0
const address=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
export function subsidy(height){
 check(natural(height),'height')
 return height===0?0:Number(5000000000n>>BigInt(Math.min(64,Math.floor((height-1)/210000))))
}
export const genesis=id(['genesis',0])
export function initial(){return {tip:genesis,height:0,coins:new Map(),work:0n,times:[],target:limit,epoch:0,supply:0}}
export const owner=key=>createPublicKey(key).export({format:'jwk'}).x
// The address is the raw public key in hexadecimal.
export const pub=key=>Buffer.from(owner(key),'base64url').toString('hex')
export function spend(keys,inputs,outputs){
 const data=bytes([network,inputs,outputs])
 return [inputs,outputs,keys.map(key=>sign(null,data,key).toString('hex'))]
}
export function apply(coins,tx,h){
 check(Array.isArray(tx)&&tx.length===3,'transaction')
 const [ins,outs,sigs]=tx
 check(tx.every(Array.isArray)&&ins.length>0&&ins.length<=64&&sigs.length===ins.length&&outs.length>0&&outs.length<=64,'shape')
 const message=bytes([network,ins,outs])
 let amount=0
 for(const [i,input] of ins.entries()){
  check(typeof input==='string','input')
  const coin=coins.get(input)
  check(coin&&coin.unlock<=h,'missing, spent or immature input')
  check(typeof sigs[i]==='string'&&/^[a-f0-9]{128}$/.test(sigs[i]),'signature')
  const key=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(coin.to,'hex').toString('base64url')}})
  check(verify(null,message,key,Buffer.from(sigs[i],'hex')),'signature')
  amount+=coin.value
  coins.delete(input)
 }
 const txid=id([ins,outs])
 for(const [i,out] of outs.entries()){
  check(Array.isArray(out)&&out.length===2,'output')
  const [to,value]=out
  check(address(to)&&natural(value)&&value>0&&value<=amount,'amount')
  amount-=value
  coins.set(txid+':'+i,{to,value,unlock:h})
 }
 return amount
}
export function targetFor(s,time){
 if(!s.height||s.height%2016)return s.target
 const period=2016*600,elapsed=Math.max(period/4,Math.min(period*4,s.times.at(-1)-s.epoch))
 const t=s.target*BigInt(elapsed)/BigInt(period)
 return t>limit?limit:t||1n
}
export function accept(s,block,now=Math.floor(Date.now()/1000)){
 check(Array.isArray(block)&&block.length===6&&bytes(block).length<=7800,'block')
 const [prev,h,time,miner,txs,nonce]=block
 check(prev===s.tip&&h===s.height+1&&natural(h)&&natural(nonce)&&address(miner),'header')
 const times=[...s.times].sort((a,b)=>a-b)
 check(natural(time)&&time>=1797786000&&time>(times[times.length>>1]??0)&&time<=now+7200,'time')
 check(Array.isArray(txs)&&txs.length<=30,'transactions')
 const target=targetFor(s,time),tip=id(block)
 check(BigInt('0x'+tip)<=target,'proof')
 const coins=new Map(s.coins)
 let reward=subsidy(h)
 for(const tx of txs)reward+=apply(coins,tx,h)
 if(reward)coins.set(tip+':reward',{to:miner,value:reward,unlock:h+100})
 const supply=s.supply+subsidy(h)
 check(supply<=cap,'supply')
 return {tip,height:h,coins,work:s.work+(max+1n)/(target+1n),times:[...s.times,time].slice(-11),target,epoch:s.height%2016===0?time:s.epoch,supply}
}
export function candidate(s,miner,txs,time,budget=100000){
 check(natural(budget)&&budget<=1000000,'budget')
 const target=targetFor(s,time),block=[s.tip,s.height+1,time,miner,txs,0]
 for(;block[5]<budget;block[5]++)if(BigInt('0x'+id(block))<=target)return block
 throw Error('budget exhausted')
}
export function replay(blocks,now){
 check(Array.isArray(blocks),'chain')
 return blocks.reduce((s,b)=>accept(s,b,now),initial())
}
export function select(current,blocks,now){
 const next=replay(blocks,now)
 return next.work>current.work?next:current
}

