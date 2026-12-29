import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const sample={
  ticket:'00000000-0000-4000-8000-000000000001',
  shop:'Example Tea Stall',
  entries:[{name:'Asha',type:'gave',amount:500,date:'2026-12-26'},
    {name:'Asha',type:'received',amount:200,date:'2026-12-27'}]
}
function startDemo(sample){
  const expires=new Date(Date.now()+1800000)
  const notes=[]
  let closed=false
  window.fetch=async(_,options)=>{
    const {ticket,op,memo}=JSON.parse(options.body)
    return {ok:true,json:async()=>{
      if(op==='queue')return closed||Date.now()>expires?[]:[{ticket:sample.ticket,expires,ledger:true,shop_name:sample.shop}]
      if(closed||ticket!==sample.ticket||Date.now()>expires)throw Error()
      if(op==='close'){closed=true;return {closed:true}}
      if(op==='note')notes.unshift({body:memo,created:new Date()})
      if(op==='customers')return [{name:'Asha',ending:'1234'}]
      if(op==='entries')return [...sample.entries].reverse()
      return {Shop:sample.shop,Expires:expires,'Ledger access':true,Notes:notes,Language:'Gujarati'}
    }}
  }
  lookup.elements[0].value=sample.ticket
  lookup.requestSubmit()
  document.querySelector('#interactive').hidden=false
  document.querySelector('#preview').remove()
}
const preview=`<main id="preview"><small>AUTOCEPT · SAMPLE DATA</small>
<h1>Shop support</h1>
<section><small>ACTIVE CASE · LEDGER VIEW</small>
<h2>Example Tea Stall</h2>
<article><strong>Asha</strong> · Phone ending 1234</article>
<article>26 Dec · Credit given <b>₹500</b></article>
<article>27 Dec · Received <b>₹200</b></article>
<h3>Balance due <b>₹300</b></h3></section>
<p>Read-only preview. Download this file and open it in Chrome to try case notes and closing a case.</p></main>`
const css=read('portal.css')+'main{margin:12px auto}b{float:right;color:#086963}h2{margin:8px 0}h1{font-size:28px}section:not(:empty){padding:16px}#lookup{display:none}'
const html=read('index.html')
 .replace('<link rel="stylesheet" href="/portal.css">','<style>'+css+'</style>')
 .replace(/<a href=.*?<\/a>/,'')
 .replace('<main>','<main id="interactive" hidden>')
 .replace('</main>','</main>'+preview)
 .replace('STAFF ONLY','SAMPLE DATA')
 .replace('Open an assignment or enter a case ID. Each lookup is recorded.','Try a case with sample data. Reload to reset.')
 .replace('<script src="/portal.js"></script>',()=>'<script>'+read('portal.js')+'\n;('+startDemo.toString()+')('+JSON.stringify(sample)+')</script>')
writeFileSync(process.argv[2]||'admin-demo.html',html)
