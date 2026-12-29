import http from 'node:http'
import postgres from 'postgres'
import {createRemoteJWKSet,jwtVerify} from 'jose'
import {readFileSync} from 'node:fs'

const {ADMIN_HOST:host,ACCESS_TEAM:team,ACCESS_AUD:audience,ADMIN_DATABASE_URL:url}=process.env
if(!/^[a-z0-9-]+$/.test(team||'') || !audience || !host || !url || process.env.ADMIN_MFA_VERIFIED!=='yes')
  throw Error('Configure private Access and MFA before starting support')
const issuer='https://'+team+'.cloudflareaccess.com'
const keys=createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'))
const db=postgres(url,{ssl:'verify-full',prepare:false,max:4,onnotice:()=>{}})
const files=new Map(['index.html','portal.js','portal.css'].map(f=>['/'+f,readFileSync(new URL(f,import.meta.url))]))
http.createServer({requestTimeout:15000},async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Robots-Tag','noindex')
  const deny=()=>{res.statusCode=403;res.end('Access unavailable')}
  if(req.headers.host!==host)return deny()
  let staff
  try {
    const {payload}=await jwtVerify(req.headers['cf-access-jwt-assertion'],keys,{
      issuer,audience,algorithms:['RS256'],requiredClaims:['exp','sub','email','iat'],maxTokenAge:'1h'
    })
    if(!payload.sub || typeof payload.email!=='string')return deny()
    staff=payload
  } catch {return deny()}
  const path=req.url==='/'?'/index.html':req.url
  if(req.method==='GET' && files.has(path)){
    res.setHeader('Content-Type',path.endsWith('js')?'text/javascript':path.endsWith('css')?'text/css':'text/html; charset=utf-8')
    return res.end(files.get(path))
  }
  if(req.method!=='POST'||path!=='/case'||req.headers.origin!=='https://'+host||req.headers['content-type']!=='application/json')return deny()
  try {
    let body=''
    req.setEncoding('utf8')
    for await(const part of req){body+=part;if(body.length>4096)return deny()}
    const {ticket,op,page,memo}=JSON.parse(body)
    if(op==='queue' ? ticket!==null : typeof ticket!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ticket))return deny()
    if(!['queue','overview','customers','entries','note','close'].includes(op)||!Number.isInteger(page)||page<0||page>1000||typeof memo!=='string')return deny()
    const [row]=await db`select khata_admin.read_case(${staff.sub},${staff.email},${ticket},${op},${page},${memo}) as data`
    if(!row.data)return deny()
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(row.data))
  }catch{return deny()}
}).listen(Number(process.env.PORT||8081))
