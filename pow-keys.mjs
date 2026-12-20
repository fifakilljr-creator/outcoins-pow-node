export const network='OUTCOINS-POW-1'
const enc=new TextEncoder()
export const hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
const raw=s=>Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
const msg=v=>enc.encode(JSON.stringify(v))
const api=crypto.subtle
async function wrap(pass,salt){
 const key=await api.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey'])
 return api.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:raw(salt),iterations:600000},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(pair,pass){
 const address=hex(await api.exportKey('raw',pair.publicKey))
 const salt=hex(crypto.getRandomValues(new Uint8Array(16))),iv=hex(crypto.getRandomValues(new Uint8Array(12)))
 const secret=await api.exportKey('pkcs8',pair.privateKey)
 const cipher=hex(await api.encrypt({name:'AES-GCM',iv:raw(iv),additionalData:msg([network,address])},await wrap(pass,salt),secret))
 return {address,salt,iv,cipher}
}
export async function unlock(w,pass){
 try{
 const secret=await api.decrypt({name:'AES-GCM',iv:raw(w.iv),additionalData:msg([network,w.address])},await wrap(pass,w.salt),raw(w.cipher))
 const key=await api.importKey('pkcs8',secret,'Ed25519',false,['sign'])
 const proof=await api.sign('Ed25519',key,msg([network,w.address]))
 const pub=await api.importKey('raw',raw(w.address),'Ed25519',false,['verify'])
 if(!await api.verify('Ed25519',pub,proof,msg([network,w.address])))throw Error()
 return key
 }catch{throw Error('Phrase incorrecte ou sauvegarde invalide.')}
}
export async function bind(w,owner,pass){
 const key=await unlock(w,pass)
 return {...w,from:owner,proof:hex(await api.sign('Ed25519',key,msg([network,'link',owner,w.address,w.salt,w.iv,w.cipher])))}
}
export function funds(coins,pool,height){
 const used=new Set(pool.flatMap(tx=>tx[0]))
 const spendable=coins.filter(([k,c])=>c.unlock<=height+1&&!used.has(k))
 const sum=rows=>rows.reduce((n,[,c])=>n+c.value,0)
 return {spendable,available:sum(spendable),locked:sum(coins.filter(([,c])=>c.unlock>height+1)),reserved:sum(coins.filter(([k])=>used.has(k)))}
}
export async function payment(key,address,recipient,qty,spendable){
 if(!/^[a-f0-9]{64}$/.test(recipient)||recipient===address||!Number.isSafeInteger(qty)||qty<1)throw Error('Adresse ou montant invalide.')
 let total=0
 const refs=[]
 for(const [ref,c] of [...spendable].sort((a,b)=>b[1].value-a[1].value)){
  if(c.to!==address)throw Error('Adresse inattendue.')
  refs.push(ref);total+=c.value
  if(total>=qty)break
 }
 if(total<qty||refs.length>30)throw Error('Solde insuffisant ou trop de sorties. Réduisez le montant.')
 const outputs=[[recipient,qty]]
 if(total>qty)outputs.push([address,total-qty])
 const sig=hex(await api.sign('Ed25519',key,msg([network,refs,outputs])))
 return [refs,outputs,refs.map(()=>sig)]
}
