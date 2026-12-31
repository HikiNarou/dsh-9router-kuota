// DSH 0.4.x owner-only connection route. Only the local 9Router dashboard is contacted.
// Uses a dedicated, in-memory HTTP client. No browser storage or CLI credentials.
import {request} from 'node:http'
import {createHash, randomBytes} from 'node:crypto'
import {CookieJar} from './vendor/cookies.js'

export const inject = ['connection']
const base = 'http://127.0.0.1:20128'
const route = '/api/r9kuota.summary'
const maxBytes = 512 * 1024
const idleTime = 30 * 60 * 1000
const maxAge = 8 * 60 * 60 * 1000
const err = code => { throw new Error(code) }
const known = new Set(['login','busy','empty','unavailable','provider','denied','setup','sso','unsupported','offline','refused','noCredit'])
function publicStatus(error) {
  return known.has(error?.message) ? error.message : 'offline'
}

// Direct loopback requests. Never follow redirects, accept a caller-supplied URL,
// copy DSH request headers, log credentials or return raw upstream responses.
async function api(path, jar, body) {
  const login = path === '/api/auth/login'
  const post = body !== undefined
  const url = base + path
  const headers = {Accept:'application/json','Accept-Encoding':'identity'}
  if (post) {
    headers['Content-Type'] = 'application/json'
    headers['Content-Length'] = Buffer.byteLength(body)
    headers.Origin = base
  }
  if (jar && !login) {
    const cookie = await jar.getCookieString(url)
    if (cookie) headers.Cookie = cookie
  }
  const response = await new Promise((resolve,reject)=>{
    const req = request({hostname:'127.0.0.1',port:20128,agent:false,path,
      method:post?'POST':'GET',headers,signal:AbortSignal.timeout(12000)},resolve)
    req.on('error',reject)
    req.end(body)
  })
  const status = response.statusCode
  if (status < 200 || status >= 300 || !response.headers['content-type']?.includes('application/json')) {
    response.destroy()
    if (status === 429) err('busy')
    if (login && [400,401,403].includes(status)) err('denied')
    if ([401,403].includes(status) || (status >= 300 && status < 400)) err('login')
    if ([404,405].includes(status)) err('unsupported')
    if (post && status===409 && path.endsWith('/codex-reset-credits')) err('noCredit')
    if (post && status>=400 && status<500) err('refused')
    if (path.startsWith('/api/usage/')) err('provider')
    err('unavailable')
  }
  let size = 0
  const parts = []
  for await (const chunk of response) {
    size += chunk.length
    if (size > (path==='/api/providers' || path.startsWith('/api/usage/stats?') ? 8*maxBytes : maxBytes)) err('unavailable')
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
function number(value) {
  if (typeof value==='string' && /^-?\d+(\.\d+)?$/.test(value.trim())) value=Number(value)
  return Number.isFinite(value) ? value : null
}

function timestamp(raw) {
  const n=number(raw)
  const ms=n!==null ? n*(n<1e12?1000:1) : typeof raw==='string'?Date.parse(raw):NaN
  return Number.isFinite(ms) && ms>0 && ms<8640000000000000 ? ms : null
}

// A credit balance is an amount, not a percentage of a fixed allowance.
function windowInfo(name,q,resetDate) {
  if (!q || typeof q!=='object' || Array.isArray(q)) return null
  const reset=timestamp(q.resetAt ?? q.resets_at ?? q.reset_at ?? q.resetTime ?? resetDate)
  if (reset && reset<=Date.now()) return null
  const total=number(q.total ?? q.limit), used=number(q.used), left=number(q.remaining)
  const unit=q.currency ?? q.unit
  const win={name,reset,unit:typeof unit==='string' && /^[\w$%./ -]{1,16}$/.test(unit)?unit:''}
  if (q.isCreditBalance===true || name==='Balance ($)' || name==='Prepaid') {
    return (left??total)===null ? null : {...win,balance:left??total}
  }
  if (q.unlimited===true) return {...win,unlimited:true,used}
  let pct=number(q.remainingPercentage)
  const spent=number(q.usedPercentage ?? q.utilization)
  if (pct===null && total>0 && (left!==null || used!==null)) pct=(left??(total-used))/total*100
  else if (pct===null && spent!==null) pct=100-spent
  if (pct!==null) return {...win,pct:Math.min(100,Math.max(0,pct)),total,left:left??(total>0 && used!==null?Math.max(0,total-used):null)}
  if (left!==null || used!==null || reset) return {...win,left,used}
  return null
}

function windows(result) {
  const source=result?.quotas
  if (!source || typeof source!=='object') return []
  const list=[]
  for (const [key,q] of Object.entries(source)) {
    const name=Array.isArray(source) ? q?.name ?? q?.model ?? q?.id : key
    if (typeof name!=='string' || !name.trim() || /[\x00-\x1f\x7f@]|:\/\/|\b(?:sk-|Bearer )/i.test(name)) continue
    const win=windowInfo(name.slice(0,96),q,result.resetDate)
    if (win) list.push(win)
  }
  return list
}

async function connections(key,jar) {
  // Quota Tracker's /client list omits providers without a dedicated usage adapter.
  let rows
  try { rows=(await api('/api/providers',jar))?.connections }
  catch (error) {
    if (error.message!=='unsupported') throw error
    rows=[]
    for (let page=1; ;page++) {
      const data=await api('/api/providers/client?provider=all&accountStatus=active&sort=priority&pageSize=500&page='+page,jar)
      const p=data?.pagination
      if (!Array.isArray(data?.connections) || p?.page!==page || !Number.isSafeInteger(p.total) || p.total<0) err('unavailable')
      rows.push(...data.connections)
      if (rows.length>=p.total) break
      if (!data.connections.length || page>=100) err('unavailable')
    }
  }
  if (!Array.isArray(rows)) err('unavailable')
  const seen=new Set(), accounts=[]
  for (const row of rows) {
    if (!row || (row.isActive!=null && row.isActive!==true)) continue
    const {id,provider,authType}=row
    if (typeof id!=='string' || !/^[\w-]{1,128}$/.test(id) || seen.has(id) ||
        /^(stats|chart|history|keys|logs|providers|request-details|request-logs|stream)$/i.test(id) ||
        typeof provider!=='string' || !/^[\w][\w.:-]{0,127}$/.test(provider)) continue
    seen.add(id)
    const ref=createHash('sha256').update(JSON.stringify([key,provider,id,authType,row.email])).digest('hex').slice(0,24)
    const email=typeof row.email==='string' && /^([\w.-])[^@]*@([\w-])/.exec(row.email)
    accounts.push({id,provider,authType,ref,mask:email?email[1]+'***@'+email[2]+'***':'',priority:number(row.priority)??Infinity})
  }
  return accounts.sort((a,b)=>a.priority-b.priority || a.provider.localeCompare(b.provider))
}

async function today(id,jar) {
  const data=await api('/api/usage/stats?period=today',jar)
  let requests=0,tokens=0
  for (const row of Object.values(data?.byAccount??{})) {
    if (row?.connectionId!==id) continue
    requests+=number(row.requests)??0
    tokens+=(number(row.promptTokens)??0)+(number(row.completionTokens)??0)
  }
  return requests>0 ? {requests,tokens} : null
}

function resetInfo(entry,credits) {
  const codex=entry.provider==='codex' && ['oauth','access_token'].includes(entry.authType)
  const claude=entry.provider==='claude' && entry.authType==='oauth'
  if (!codex && !claude) return {status:'automatic'}
  const count=number(credits?.availableCount)
  if (!Number.isSafeInteger(count) || count<0) return {status:'unknown'}
  if (!count) return {status:'noCredit',count}
  if (codex) return {status:'ready',count}
  const grant=credits.nextGrantId, until=timestamp(credits.cooldownUntil)
  if (until>Date.now()) return {status:'cooldown',count,until}
  const item=Array.isArray(credits.grants)?credits.grants.find(g=>g?.id===grant):null
  const end=timestamp(item?.endsAt??credits.expiresAt)
  if (typeof grant!=='string' || !/^[a-z0-9_-]{1,40}$/.test(grant) || (end && end<=Date.now()) ||
      !item || item.paused || item.usableNow!==true || !(number(item.resetsLeft)>0) || timestamp(item.startsAt)>Date.now()) {
    return {status:'ineligible',count}
  }
  return {status:'ready',count,grant}
}

async function check(key,page,ref,jar,force) {
  const rows=await connections(key,jar)
  if (!rows.length) return {status:'empty'}
  const accounts=rows.map(({ref,provider,mask})=>({ref,provider,mask}))
  const pos=ref ? rows.findIndex(row=>row.ref===ref) : Math.min(page,rows.length)-1
  if (pos<0) return {status:'changed',accounts}
  const entry=rows[pos], path='/api/usage/'+entry.id
  const info={accounts,index:pos+1,total:rows.length,...accounts[pos]}
  let result
  try { result=await api(path+(force?'?force=1':''),jar) }
  catch (error) {
    let status=publicStatus(error)
    if (status==='login') {
      const state=await api('/api/auth/status',jar)
      if (!state?.authenticated && state?.requireLogin!==false) return {status:'login'}
      status='provider'
    }
    if (status!=='unsupported') return {...info,status}
  }
  if (result?.error) return {...info,status:'provider'}
  const quotas=windows(result)
  let reset=resetInfo(entry,result?.resetCredits)
  if (entry.provider==='codex' && reset.status==='unknown') {
    const credits=await api(path+'/codex-reset-credits',jar).catch(()=>null)
    reset=resetInfo(entry,credits)
  }
  const usage=quotas.length ? null : await today(entry.id,jar).catch(()=>null)
  const session=quotas.find(w=>w.name==='session')??null, weekly=quotas.find(w=>w.name==='weekly')??null
  return {...info,status:quotas.length?'ok':'missing',quotas,session,weekly,reset,usage,at:Date.now(),accountId:entry.id}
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
  const resetting = new Set()
  let disposed=false
  function forget(key) {
    sessions.delete(key)
    recent.delete(key)
  }
  function sweep() {
    const now=Date.now()
    for(const [key,s] of sessions) if(now>=s.until || now-s.last>=idleTime) forget(key)
    for(const [key,r] of recent) if(now-r.at>(r.ticket?300000:20000)) recent.delete(key)
  }
  function send(body,status=200) {
    return Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
  }
  async function summary(key,page,ref,manual) {
    const item=sessions.get(key)
    if(item) item.last=Date.now()
    let record=recent.get(key)
    if (!record || manual || record.page!==page || record.ref!==ref || Date.now()>=record.expires) {
      if (!record && recent.size>=40) return send({status:'busy',connected:!!item})
      const task=check(key,page,ref,item?.jar,manual).catch(e=>({status:publicStatus(e)}))
      record={at:Date.now(),expires:Date.now()+20000,page,ref,task}
      recent.set(key,record)
    }
    const {accountId,reset,...result}=await record.task
    if (item!==sessions.get(key)) return send({status:'login',connected:false})
    if(result.status==='login') forget(key)
    else if (reset) {
      const {grant,...publicReset}=reset
      result.reset=publicReset
      for (const ms of [...result.quotas.map(q=>q.reset),reset.until]) {
        if (ms) record.expires=Math.min(record.expires,ms)
      }
      if (key!=='guest' && reset.status==='ready' && !resetting.has(accountId) && recent.get(key)===record) {
        record.id=accountId
        record.ticket??=randomBytes(16).toString('hex')
        publicReset.ticket=record.ticket
      }
    } else if (recent.get(key)===record) recent.delete(key)
    return send({...result,connected:sessions.has(key)})
  }
  // Only a one-use offer for the displayed account can spend a provider credit.
  async function redeem(key,body,signal) {
    const record=recent.get(key), item=sessions.get(key)
    if (body.confirmed!==true || typeof body.ticket!=='string' || !record?.ticket || record.ticket!==body.ticket) {
      return send({status:'stale'},409)
    }
    if (resetting.has(record.id)) return send({status:'busy'},409)
    resetting.add(record.id)
    for (const [k,r] of recent) if (r.id===record.id) recent.delete(k)
    let submitted=false
    try {
      const shown=await record.task
      if (body.ref!==shown.ref) return send({status:'stale'},409)
      const rows=await connections(key,item?.jar)
      const entry=rows.find(row=>row.ref===shown.ref)
      if (!entry) return send({status:'stale'},409)
      const codex=entry.provider==='codex', path='/api/usage/'+entry.id
      const credits=codex ? await api(path+'/codex-reset-credits',item?.jar) :
        (await api(path+'?force=1',item?.jar))?.resetCredits
      const live=resetInfo(entry,credits)
      if (live.status!=='ready') return send({status:live.status},409)
      if (live.grant!==shown.reset.grant || live.count!==shown.reset.count || signal.aborted || disposed ||
          item!==sessions.get(key) || Date.now()-record.at>300000) return send({status:'stale'},409)
      submitted=true
      const result=codex ? await api(path+'/codex-reset-credits',item?.jar,'{}') :
        await api(path+'/claude-reset',item?.jar,JSON.stringify({grantId:live.grant}))
      const ok=codex ? result?.reset===true : result?.ok===true && result.result==='reset'
      return send({status:ok?'reset':'unconfirmed'})
    } catch (error) {
      const status=publicStatus(error)
      return send({status:submitted && !['noCredit','refused','unsupported','busy','login'].includes(status)?'unconfirmed':status})
    } finally {
      resetting.delete(record.id)
    }
  }
  // DSH's exact-route dispatcher checks owner access before invoking the plugin.
  async function handle(req) {
    sweep()
    let key='guest',page,ref,manual=false
    if (req.method==='POST') {
      if (disposed || !localRequest(req) || req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') {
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
      if (body.action==='reset') return redeem(key,body,req.signal)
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
        ref=body.ref
        if (ref!==undefined && (typeof ref!=='string' || !/^[a-f0-9]{24}$/.test(ref))) return send({status:'invalid'},400)
        manual=body.refresh===true
      } else return send({status:'invalid'},400)
    } else if (req.method==='GET') {
      // Backward-compatible public-data check. A GET cannot access a login.
      page=Number(new URL(req.url).searchParams.get('page')??'1')
    } else return send({status:'invalid'},405)
    if(!Number.isSafeInteger(page) || page<1 || page>999999) return send({status:'invalid'},400)
    return summary(key,page,ref,manual)
  }
  ctx.effect(()=>{
    const unregister=ctx.connection.fetch.register({path:route,methods:['GET','POST'],requestBody:'buffered',fetch:handle})
    const interval=setInterval(sweep,60000)
    interval.unref?.()
    return ()=>{disposed=true;clearInterval(interval);sessions.clear();recent.clear();return unregister?.()}
  },'9Router quota (owner)')
}
