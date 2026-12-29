import { chromium } from 'playwright'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath:existsSync(chrome)?chrome:undefined})
try {
 const page=await browser.newPage({viewport:{width:360,height:760}})
 page.setDefaultTimeout(4000)
 await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname
   if(path==='/case'){
     const {op,memo}=route.request().postDataJSON()
     if(op==='queue')return route.fulfill({json:[{ticket:crypto.randomUUID(),shop_name:'Example Store',ledger:true,expires:new Date(Date.now()+60000)}]})
     if(op==='close')return route.fulfill({json:{closed:true}})
     return route.fulfill({json:op==='customers'?[{name:'Test customer'}]:
       {Shop:'Example Store','Ledger access':true,Notes:memo?[{created:new Date(),body:memo}]:[]}})
   }
   const file={'/':'index.html','/portal.js':'portal.js','/portal.css':'portal.css'}[path]
   return file?route.fulfill({path:'admin/'+file}):route.abort()
 })
 await page.goto('https://example.test/')
 await page.getByLabel('Case ID').fill(crypto.randomUUID())
 await page.getByText('Open case',{exact:true}).click()
 await page.getByLabel('Internal note').fill('Reviewed case')
 await page.getByText('Save note').click()
 await page.getByText(/Reviewed case/).waitFor()
 await page.getByText('Customers').click()
 await page.getByText(/Test customer/).waitFor()
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.getByText('My active cases').click()
 await page.getByRole('button',{name:'Example Store'}).click()
 await page.getByLabel('Internal note').fill('Resolved')
 page.once('dialog',d=>d.accept())
 await page.getByText('Close case').click()
 await page.getByText(/Case closed/).waitFor()
 console.log('Mobile support UI passed with fixture responses')
}finally{await browser.close()}
