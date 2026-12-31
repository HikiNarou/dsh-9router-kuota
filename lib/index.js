// DSH 0.4.x owner-only connection route. Only the local 9Router dashboard is contacted.
// Uses a dedicated, in-memory HTTP client. No browser storage or CLI credentials.
import {request} from 'node:http'
import {CookieJar} from './vendor/cookies.js'

export const inject = ['connection']
const base = 'http://127.0.0.1:20128'
const route = '/api/r9kuota.summary'
const maxBytes = 512 * 1024
const idleTime = 30 * 60 * 1000
const maxAge = 8 * 60 * 60 * 1000
const err = code => { throw new Error(code) }
const known = new Set(['login','busy','empty','unavailable','provider','denied','setup','sso','unsupported','offline'])
function publicStatus(error) {
  return known.has(error?.message) ? error.message : 'offline'
}

// Direct loopback requests. Never follow redirects, accept a caller-supplied URL,
// copy DSH request headers, log credentials or return raw upstream responses.
async function api(path, jar, body) {
  const login = path === '/api/auth/login'
  const url = base + path
  const headers = {Accept:'application/json','Accept-Encoding':'identity'}
  if (login) {
    headers['Content-Type'] = 'application/json'
    headers['Content-Length'] = Buffer.byteLength(body)
    headers.Origin = base
  } else if (jar) {
    const cookie = await jar.getCookieString(url)
    if (cookie) headers.Cookie = cookie
  }
  const response = await new Promise((resolve,reject)=>{
    const req = request({hostname:'127.0.0.1',port:20128,agent:false,path,
      method:login?'POST':'GET',headers,signal:AbortSignal.timeout(12000)},resolve)
    req.on('error',reject)
    req.end(body)
  })
  const status = response.statusCode
  if (status < 200 || status >= 300 || !response.headers['content-type']?.includes('application/json')) {
    response.destroy()
    if (status === 429) err('busy')
    if (login && [400,401,403].includes(status)) err('denied')
    if ([401,403].includes(status) || (status >= 300 && status < 400)) err('login')
    if (path.startsWith('/api/usage/')) err('provider')
    err('unavailable')
  }
  let size = 0
  const parts = []
  for await (const chunk of response) {
    size += chunk.length
    if (size > maxBytes) err('unavailable')
    parts.push(chunk)
  }
  let data
  try { data=JSON.parse(Buffer.concat(parts).toString('utf8')) }
  catch { err('unavailable') }
  if (login && !data?.mustChangePassword) {
    for (const entry of response.headers['set-cookie'] ?? []) {
      await jar.setCookie(entry,url,{ignoreError:true})
    }
  }
  return data
}

async function signIn(password) {
  const status=await api('/api/auth/status')
  if (typeof status?.requireLogin !== 'boolean' || typeof status.authenticated !== 'boolean') err('unsupported')
  if (!status.requireLogin) return null
  if (['oidc','saml','sso'].includes(status.authMode)) err('sso')
  const jar=new CookieJar()
  const result=await api('/api/auth/login',jar,JSON.stringify({password}))
  if (result?.mustChangePassword) err('setup')
  const checked=await api('/api/auth/status',jar)
  if (!checked?.authenticated) err('denied')
  const now=Date.now()
  return {jar,until:now+maxAge,last:now}
}
// A missing, expired or unknown limit is never treated as "full".
function windowInfo(q) {
  if (!q || q.unlimited === true || !Number.isFinite(q.total) || q.total <= 0) return null
  const left = Number.isFinite(q.remaining) ? q.remaining :
    Number.isFinite(q.used) ? q.total - q.used : NaN
  if (!Number.isFinite(left)) return null
  const raw = q.resetAt
  const ms = typeof raw === 'number' ? raw * (raw < 1e12 ? 1000 : 1)
    : typeof raw === 'string' && raw.trim() ? Date.parse(raw) : NaN
  const reset = Number.isFinite(ms) && ms > 0 && ms < 8640000000000000 ? ms : null
  if (reset && reset <= Date.now()) return null
  return { pct: Math.min(100, Math.max(0, left / q.total * 100)), reset }
}

async function check(page, jar) {
  const list = await api('/api/providers/client?provider=codex&accountStatus=active&sort=priority&pageSize=1&page=' + page, jar)
  const rows = list?.connections
  if (!Array.isArray(rows)) err('unavailable')
  if (!rows.length) return {status:'empty'}
  const entry = rows[0]
  if (rows.length !== 1 || entry?.provider !== 'codex' || entry.isActive === false ||
    typeof entry.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.id)) err('unavailable')
  const total = list.pagination?.total
  const index = list.pagination?.page
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(total) || index < 1 || index > total) err('unavailable')
  let result
  try { result = await api('/api/usage/' + entry.id,jar) }
  catch (error) {
    let status=publicStatus(error)
    if (status==='login') {
      // The account's provider may need reconnecting even after dashboard sign-in.
      const state=await api('/api/auth/status',jar)
      if (state?.authenticated || state?.requireLogin===false) status='provider'
    }
    return {status,index,total}
  }
  if (result?.error) return {status:'provider',index,total}
  const session = windowInfo(result?.quotas?.session)
  const weekly = windowInfo(result?.quotas?.weekly)
  return {status:(session||weekly)?'ok':'missing',session,weekly,index,total,at:Date.now()}
}

function localRequest(req) {
  const origin=req.headers.get('origin')
  // DSH's Desktop bridge can forward owner-authenticated calls without Origin.
  if (!origin || origin==='dsh-app://app') return true
  try {
    const u=new URL(origin)
    return ['http:','https:'].includes(u.protocol) && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)
  } catch {return false}
}

export function apply(ctx) {
  const sessions = new Map()
  const pending = new Set()
  const recent = new Map()
  let disposed=false
  function forget(key) {
    sessions.delete(key)
    for(const k of recent.keys()) if(k.startsWith(key+'/')) recent.delete(k)
  }
  function sweep() {
    const now=Date.now()
    for(const [key,s] of sessions) if(now>=s.until || now-s.last>=idleTime) forget(key)
    for(const [key,r] of recent) if(now-r.at>20000) recent.delete(key)
  }
  function send(body,status=200) {
    return Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
  }
  async function summary(key,page,manual) {
    const item=sessions.get(key)
    if(item) item.last=Date.now()
    const cacheKey=key+'/'+page
    if (manual) recent.delete(cacheKey)
    if(!recent.has(cacheKey)) {
      if (recent.size>=40) return send({status:'busy',connected:!!item})
      const task=check(page,item?.jar).catch(e=>({status:publicStatus(e)}))
      recent.set(cacheKey,{at:Date.now(),task})
    }
    const record=recent.get(cacheKey)
    const result=await record.task
    if (item!==sessions.get(key)) return send({status:'login',connected:false})
    if(result.status==='login') forget(key)
    else if (result.status!=='ok' && recent.get(cacheKey)===record) recent.delete(cacheKey)
    return send({...result,connected:sessions.has(key)})
  }
  // DSH's exact-route dispatcher checks owner access before invoking the plugin.
  async function handle(req) {
    sweep()
    let key='guest',page,manual=false
    if (req.method==='POST') {
      if (disposed || !localRequest(req) || !req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
        return send({status:'owner'},403)
      }
      let body
      try {
        if(Number(req.headers.get('content-length')||0)>8192) err('invalid')
        const raw=await req.text()
        if (raw.length>8192) err('invalid')
        body=JSON.parse(raw)
      } catch { return send({status:'invalid'},400) }
      if (typeof body?.view!=='string' || !/^[a-f0-9]{32}$/.test(body.view)) return send({status:'invalid'},400)
      key=body.view
      if (body.action==='disconnect') {
        forget(key)
        return send({status:'login',connected:false})
      }
      if(body.action==='connect') {
        if(typeof body.password!=='string' || !body.password || body.password.length>1024) return send({status:'invalid'},400)
        if(pending.has(key)||pending.size>=2||sessions.size>=12) return send({status:'busy'})
        pending.add(key)
        forget(key)
        try {
          const account=await signIn(body.password)
          if (disposed || req.signal.aborted) return send({status:'login'})
          if(account) sessions.set(key,account)
        } catch(error) {return send({status:publicStatus(error),connected:false})}
        finally {body.password='';pending.delete(key)}
        page=1
        manual=true
      } else if (body.action==='summary') {
        page=body.page
        manual=body.refresh===true
      } else return send({status:'invalid'},400)
    } else {
      // Backward-compatible public-data check. A GET cannot access a login.
      page=Number(new URL(req.url).searchParams.get('page')??'1')
    }
    if(!Number.isSafeInteger(page) || page<1 || page>999999) return send({status:'invalid'},400)
    return summary(key,page,manual)
  }
  ctx.effect(()=>{
    const unregister=ctx.connection.fetch.register({path:route,methods:['GET','POST'],requestBody:'buffered',fetch:handle})
    const interval=setInterval(sweep,60000)
    interval.unref?.()
    return ()=>{disposed=true;clearInterval(interval);sessions.clear();recent.clear();return unregister?.()}
  },'9Router quota (owner)')
}
