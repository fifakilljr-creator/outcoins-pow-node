const el=id=>document.getElementById(id)
const amount=n=>(n/1e8).toLocaleString('fr-FR',{maximumFractionDigits:8})
async function api(path){const r=await fetch('./'+path,{credentials:'omit'});if(!r.ok)throw Error();return r.json()}
async function refresh(){
 try{
 const [s,rows]=await Promise.all([api('status'),api('recent')])
 for(const k of ['height','tip','pending'])el(k).textContent=s[k]
 for(const k of ['reward','supply'])el(k).textContent=amount(s[k])
 el('state').textContent='Mis à jour à '+new Date().toLocaleTimeString('fr-FR')
 const t=document.createElement('table')
 function row(data){const r=t.insertRow();for(const x of data)r.insertCell().textContent=x;return r}
 row(['Bloc','Date','Adresse du mineur','Transactions'])
 for(const b of rows){
 const r=row([b.height,new Date(b.time*1000).toLocaleString('fr-FR'),b.miner.slice(0,14)+'…',b.count])
 const a=document.createElement('a');a.textContent=b.height;a.href='./block/'+b.height;r.cells[0].replaceChildren(a)
 }
 el('recent').replaceChildren(rows.length?t:'En attente du premier bloc')
 }catch{el('state').textContent='Connexion interrompue'}
}
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 try{
 const [s,c]=await Promise.all([api('status'),api('coins/'+document.querySelector('input').value)])
 const sum=xs=>amount(xs.reduce((n,[,x])=>n+x.value,0))
 el('balance').textContent=c.length>=1000?'Utilise la commande balance pour le total complet.':'Total '+sum(c)+' OUT-POW · Dépensable au prochain bloc '+sum(c.filter(([,x])=>x.unlock<=s.height+1))
 }catch{el('balance').textContent='Adresse indisponible'}
}
refresh();setInterval(refresh,15000)
