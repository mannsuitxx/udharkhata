const lookup=document.querySelector('#lookup')
const panel=document.querySelector('section')
let ticket='', version=0, expiry, deadline=Infinity
function clear(){
  version++
  ticket=''
  deadline=Infinity
  lookup.reset()
  panel.replaceChildren()
}
window.addEventListener('pagehide',clear)
document.querySelector('#queue').onclick=()=>load('queue')
lookup.oninput=()=>{version++;panel.replaceChildren()}
lookup.onsubmit=e=>{
  e.preventDefault()
  ticket=lookup.elements[0].value.trim()
  deadline=Infinity
  load('overview')
}
function add(tag,text='',parent=panel){
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
async function load(op,page=0,memo=''){
  if(op==='queue'){clear();ticket=null}
  const request=++version
  clearTimeout(expiry)
  expiry=setTimeout(clear,Math.min(300000,deadline-Date.now()))
  panel.textContent='Loading…'
  try{
    const response=await fetch('/case',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ticket,op,page,memo})})
    if(!response.ok)throw Error()
    const data=await response.json()
    if(request!==version)return
    if(data.closed){
      clear()
      panel.textContent='Case closed. Your access to this case has ended.'
      return
    }
    panel.replaceChildren()
    const nav=add('nav')
    function action(label,target,n=0){
      add('button',label,nav).onclick=()=>load(target,n)
    }
    if(Array.isArray(data)){
      if(op!=='queue')action('Overview','overview')
      if(page)action('Previous',op,page-1)
      if(data.length===25 && page<1000)action('Next',op,page+1)
      add('h2',({queue:'Active cases',customers:'Customers',entries:'Entries'})[op]+' · Page '+(page+1))
      if(!data.length)add('p','No more records')
      for(const row of data){
        const card=add('article')
        if(op==='queue'){
          add('button',row.shop_name,card).onclick=()=>{
            lookup.elements[0].value=ticket=row.ticket
            load('overview')
          }
          add('p',(row.ledger?'Ledger view':'Profile only')+' · Expires '+new Date(row.expires).toLocaleString(),card)
          add('small',row.ticket,card)
        }else{
          add('strong',row.name,card)
          if(op==='entries'){
            const amount=Number(row.amount).toLocaleString('en-IN',{style:'currency',currency:'INR'})
            add('div',row.date+' · '+(row.type==='gave'?'Credit given ':'Received ')+amount,card)
          }else add('div',row.ending?'Phone ending '+row.ending:'No phone saved',card)
        }
      }
      return
    }
    if(data['Ledger access']){
      action('Customers','customers')
      action('Entries','entries')
    }
    add('h2',data.Shop)
    if(data.Expires){
      clearTimeout(expiry)
      deadline=Date.parse(data.Expires)
      expiry=setTimeout(clear,Math.min(300000,deadline-Date.now()))
      data.Expires=new Date(data.Expires).toLocaleString()
    }
    add('p','Cloud records only. Offline changes may still be pending.')
    for(const [k,v] of Object.entries(data)){
      if(!['Shop','Notes'].includes(k))add('article',k+' · '+(typeof v==='boolean'?v?'Yes':'No':v))
    }
    add('h3','Internal notes')
    const form=add('form')
    const input=add('textarea','',form)
    input.required=true
    input.maxLength=500
    input.placeholder='Leave out private customer details'
    input.setAttribute('aria-label','Internal note')
    add('button','Save note',form)
    const close=add('button','Close case',form)
    close.type='button'
    close.className='close'
    close.onclick=()=>{
      if(!input.value.trim()){input.placeholder='Enter a resolution before closing';input.focus();return}
      if(confirm('Save this resolution and end access to '+data.Shop+'?'))load('close',0,input.value)
    }
    form.onsubmit=e=>{e.preventDefault();if(input.value.trim())load('note',0,input.value)}
    for(const note of data.Notes||[])add('article',new Date(note.created).toLocaleString()+' · '+note.body)
  }catch{
    if(request===version)panel.textContent='Case unavailable. Check your assignment or sign in again.'
  }
}
