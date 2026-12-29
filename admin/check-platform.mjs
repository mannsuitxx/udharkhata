import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath:existsSync(chrome)?chrome:undefined})
try{
 for(const enabled of [false,true]){
 const p=await browser.newPage({javaScriptEnabled:enabled,viewport:{width:360,height:800}})
 p.setDefaultTimeout(2500)
 await p.goto(new URL('platform.html',import.meta.url).href)
 assert.equal(await p.locator('details').count(),4)
 const click=t=>p.getByText(t,{exact:true}).first().click()
 for(const tab of ['Plans','Coupons','Activity','Shops']){
 await click(tab)
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 if(!enabled)continue
 await p.fill('#search','Asha')
 assert.equal(await p.locator('details').count(),1)
 const open=()=>p.locator('summary').first().click()
 await open()
 await p.locator('details select').selectOption('Plus')
 await click('Save plan')
 await click('Coupons')
 for(const [name,value] of Object.entries({code:'TEST25',discount:'25',limit:'1',end:'2099-01-01'}))await p.fill('[name='+name+']',value)
 await click('Create coupon')
 await click('Shops')
 await open()
 await p.getByText(/Apply ·/).first().click()
 assert.match(await p.locator('output').innerText(),/149.25/)
 for(const action of ['Pause access','Restore access']){
 await open()
 await p.locator('details input').fill('Review')
 await click(action)
 }
 assert.equal(await p.locator('#active').innerText(),'3')
 await click('Activity')
 assert.equal(await p.locator('#history .line').count(),5)
 }
 console.log('Platform preview passed')
}finally{await browser.close()}
