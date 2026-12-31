import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {syncBuiltinESMExports} from 'node:module'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {once} from 'node:events'
import {apply} from '../lib/index.js'

const view='a'.repeat(32), url='http://localhost/api/r9kuota.summary'
const headers={'content-type':'application/json',origin:'dsh-app://app'}
const account=(provider,priority=1,authType='oauth')=>({provider,id:'id-'+provider,priority,authType,isActive:true})
const future=Date.now()+3600000
const claude=()=>({availableCount:1,nextGrantId:'grant_1',grants:[{id:'grant_1',usableNow:true,resetsLeft:1,endsAt:future}]})

// Redirect only the host's native HTTP transport to an ephemeral loopback dashboard.
async function setup(t,rows,usage={}) {
  const state={rows,usage,requests:[],writes:[],credits:1}
  const server=http.createServer(async (req,res)=>{
    const target=new URL(req.url,'http://localhost'), path=target.pathname
    const reply=(data,status=200)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data))
    let raw=''
    for await (const part of req) raw+=part
    state.requests.push([req.method,req.url])
    const signed=req.headers.cookie==='session=test-only'
    if (path==='/api/auth/status') return reply({requireLogin:true,authenticated:signed,authMode:'password'})
    if (path==='/api/auth/login') {
      if (JSON.parse(raw).password!=='dashboard-test') return reply({},401)
      res.setHeader('set-cookie','session=test-only; Path=/; HttpOnly')
      return reply({ok:true})
    }
    if (state.protected && !signed) return reply({error:'secret'},401)
    if (path==='/api/providers') {
      if (state.redirect) return res.writeHead(302,{location:'http://example.invalid'}).end()
      if (state.legacy) return reply({},404)
      return reply({connections:state.rows})
    }
    if (path==='/api/providers/client') {
      const page=Number(target.searchParams.get('page'))
      return reply({connections:state.rows.slice(page-1,page),pagination:{page,total:state.rows.length}})
    }
    if (path==='/api/usage/stats') return reply({byAccount:state.stats,byApiKey:{secret:1}})
    if (path.endsWith('/codex-reset-credits') && req.method==='GET') return reply({availableCount:state.credits})
    if (req.method==='POST') {
      state.writes.push([path,JSON.parse(raw),req.headers.origin])
      if (state.drop) return res.destroy()
      if (state.refusal) return reply({error:'private failure'},state.refusal)
      if (state.failure) return reply({reset:false,ok:false})
      if (path.endsWith('/codex-reset-credits')) state.credits=state.usage['id-codex'].resetCredits.availableCount=0
      return reply(path.endsWith('/claude-reset')?{ok:true,result:'reset'}:{reset:true,windows_reset:2})
    }
    const id=path.split('/').at(-1)
    if (state.fail===id) return reply({error:'secret'},401)
    return reply(state.usage[id]??{message:'Usage API not implemented'})
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const native=http.request
  t.mock.method(http,'request',(opts,cb)=>{
    assert.equal(opts.hostname,'127.0.0.1')
    assert.equal(opts.port,20128)
    return native({...opts,port:server.address().port},cb)
  })
  syncBuiltinESMExports()
  let handle,dispose
  apply({effect:fn=>{dispose=fn()},connection:{fetch:{register:route=>{
    assert.equal(route.path,'/api/r9kuota.summary')
    handle=route.fetch
  }}}})
  t.after(async()=>{
    await dispose()
    t.mock.restoreAll()
    syncBuiltinESMExports()
    await new Promise(resolve=>server.close(resolve))
  })
  state.fetch=init=>handle(new Request(url,init))
  state.call=async (body={})=>{
    const response=await state.fetch({method:'POST',headers,body:JSON.stringify({view,page:1,action:'summary',...body})})
    assert.equal(response.headers.get('cache-control'),'no-store')
    return response.json()
  }
  return state
}

const redeem=info=>({action:'reset',ref:info.ref,ticket:info.reset.ticket,confirmed:true})

test('all 9Router 0.6.5 usage adapters plus Qwen and custom providers are selectable without a runtime allowlist',async t=>{
  const providers=`github gemini-cli google-ai-plan antigravity claude codex kiro qoder qoder-cn iflow ollama
    glm glm-cn minimax minimax-cn minimax-code minimax-code-global vercel-ai-gateway codebuddy-cn codebuddy-intl
    grok-cli kimi opencode-go opencode-zen deepseek groq openrouter zed xiaomi-mimo commandcode synthetic deeprelay
    opendesign-go cursor clinepass qwen openai-compatible-abc`.split(/\s+/)
  const rows=providers.map((p,i)=>account(p,i+1,i%2?'oauth':'apikey'))
  const s=await setup(t,rows)
  for(const row of rows) {
    s.usage[row.id]={quotas:{[row.provider]:{total:1000,used:950,remainingPercentage:5.01,resetAt:future}}}
  }
  const info=await s.call()
  assert.deepEqual(info.accounts.map(a=>a.provider),providers)
  for(const {ref,provider} of info.accounts) {
    const result=await s.call({ref})
    assert.equal(result.provider,provider)
    assert.equal(result.quotas[0].name,provider)
    assert.equal(result.quotas[0].pct,5.01)
    assert.equal(result.quotas[0].reset,future)
    assert.equal(Boolean(result.reset.ticket),provider==='codex',provider)
  }
  assert.deepEqual(s.writes,[])
})

test('lists active connections, resolves by stable identity and never exports router credentials',async t=>{
  const rows=[account('qwen',3),account('kimi',2),{...account('codex'),email:'user@example.org',apiKey:'secret',accessToken:'sensitive'},
    {...account('claude'),isActive:false},{...account('test'),id:'../etc'},account('openai-compatible-custom',4)]
  const s=await setup(t,rows,{
    'id-codex':{quotas:{session:{total:100,used:10},weekly:{total:5,remaining:0},review_weekly:{remainingPercentage:0.05}},resetCredits:{availableCount:1},raw:'secret'},
    'id-kimi':{quotas:{Ratelimit:{total:'900',remaining:'270',resetAt:future},Weekly:{used:1,total:2}}},
    'id-openai-compatible-custom':{quotas:[{name:'Search',remaining:4,limit:20}]},
  })
  const first=await s.call()
  assert.deepEqual(first.accounts.map(a=>a.provider),['codex','kimi','qwen','openai-compatible-custom'])
  assert.equal(first.total,4)
  assert.deepEqual(first.quotas.map(q=>q.pct),[90,0,0.05])
  assert.equal(first.session.pct,90)
  assert.equal(first.weekly.pct,0)
  assert.doesNotMatch(JSON.stringify(first),/user@|example.org|secret|sensitive|id-codex/)
  assert.equal((await s.call()).ref,first.ref)
  assert.equal(s.requests.length,2)
  rows[1].priority=7
  const kimi=await s.call({ref:first.accounts[1].ref,page:2})
  assert.equal(kimi.index,4)
  assert.deepEqual(kimi.quotas.map(q=>q.pct),[30,50])
  assert.equal(kimi.reset.status,'automatic')
  assert.equal((await s.call({page:3})).quotas[0].pct,20)
  rows[1].isActive=false
  assert.equal((await s.call({ref:kimi.ref,refresh:true})).status,'changed')
  assert.equal(s.writes.length,0)
})

test('retains named windows, real zero, amounts, unlimited, and only unexpired limits',async t=>{
  const s=await setup(t,[account('claude')],{'id-claude':{quotas:{
    'session (5h)':{used:25,total:100,resetAt:future},'weekly (7d)':{used:180,total:100,resetAt:String(Math.trunc(future/1000))},
    'weekly opus (7d)':{remainingPercentage:61.2,resetAt:new Date(future).toISOString()},
    balance:{isCreditBalance:true,total:1.75,used:0,currency:'USD'},free:{unlimited:true,used:4},
    count:{remaining:0},unknown:{total:0},bad:null,expired:{remainingPercentage:50,resetAt:Date.now()-10},
    'Balance ($)':{unit:'USD',total:8.25,used:0,remainingPercentage:100},
    'Bearer secret':{total:100,used:50},
  }}})
  const {quotas}=await s.call()
  assert.equal(quotas.length,7)
  assert.deepEqual(quotas.slice(0,3).map(q=>q.pct),[75,0,61.2])
  assert.equal(quotas[1].reset,Math.trunc(future/1000)*1000)
  assert.equal(quotas[2].reset,future)
  assert.equal(quotas[3].balance,1.75)
  assert.equal(quotas[3].pct,undefined)
  assert.equal(quotas[4].unlimited,true)
  assert.equal(quotas[5].left,0)
  assert.equal(quotas[6].balance,8.25)
  assert.equal(quotas[6].pct,undefined)
})

test('Qwen and unknown providers get isolated today stats without fabricated percentages',async t=>{
  const s=await setup(t,[account('qwen'),account('new-provider',2)])
  s.legacy=true
  s.stats={a:{connectionId:'id-qwen',requests:2,promptTokens:19,completionTokens:1},b:{connectionId:'id-qwen',requests:3,completionTokens:3},c:{connectionId:'other',requests:99}}
  const info=await s.call()
  assert.equal(info.status,'missing')
  assert.equal(info.total,2)
  assert.equal(info.quotas.length,0)
  assert.deepEqual(info.usage,{requests:5,tokens:23})
  assert.equal(info.reset.ticket,undefined)
  assert.equal((await s.call({page:2})).usage,null)
  assert.equal((await s.call({...redeem(info),ticket:'fake',provider:'codex'})).status,'stale')
  assert.deepEqual(s.writes,[])
})

test('dashboard sign-in, cookie isolation, provider rejection, disconnect and input guard',async t=>{
  const s=await setup(t,[account('claude')],{'id-claude':{quotas:{weekly:{total:100,used:2}},resetCredits:claude()}})
  s.protected=true
  assert.equal((await s.call()).status,'login')
  assert.equal((await s.call({action:'connect',password:'wrong'})).status,'denied')
  const info=await s.call({action:'connect',password:'dashboard-test'})
  assert.equal(info.connected,true)
  assert.equal(info.status,'ok')
  assert.doesNotMatch(JSON.stringify(info),/session=test-only|dashboard-test|grant_1/)
  assert.equal((await s.call({view:'b'.repeat(32)})).status,'login')
  assert.equal((await (await s.fetch()).json()).status,'login')
  assert.equal((await s.call({page:-1})).status,'invalid')
  assert.equal((await s.call({ref:'../connection'})).status,'invalid')
  assert.equal((await s.fetch({method:'POST',headers:{...headers,origin:'https://example.org'},body:JSON.stringify(redeem(info))})).status,403)
  assert.equal((await s.fetch({method:'POST',headers:{...headers,'content-type':'application/jsonp'},body:'{}'})).status,403)
  assert.equal((await s.call(redeem(info))).status,'reset')
  assert.deepEqual(s.writes,[['/api/usage/id-claude/claude-reset',{grantId:'grant_1'},'http://127.0.0.1:20128']])
  s.fail='id-claude'
  assert.equal((await s.call({refresh:true})).status,'provider')
  assert.equal((await s.call({action:'disconnect'})).connected,false)
  assert.equal((await s.call()).status,'login')
  s.redirect=true;s.protected=false
  assert.equal((await s.call()).status,'login')
})

test('Codex credit confirmation binds view and account; concurrent clicks, replay and stale selections cannot spend twice',async t=>{
  const s=await setup(t,[account('codex',1,'access_token')],{'id-codex':{resetCredits:{availableCount:1},quotas:{session:{total:100,used:100}}}})
  const offer=redeem(await s.call())
  assert.ok(offer.ticket)
  assert.equal((await s.call({...offer,view:'b'.repeat(32)})).status,'stale')
  assert.equal((await s.call({...offer,confirmed:false})).status,'stale')
  assert.equal((await s.call({...offer,ref:'another'})).status,'stale')
  const stale=redeem(await s.call())
  s.rows[0].isActive=false
  assert.equal((await s.call(stale)).status,'stale')
  s.rows[0].isActive=true
  const current=redeem(await s.call())
  const replies=await Promise.all([s.call(current),s.call(current)])
  assert.deepEqual(replies.map(r=>r.status).sort(),['reset','stale'])
  assert.equal((await s.call(current)).status,'stale')
  assert.equal((await s.call({refresh:true})).reset.status,'noCredit')
  assert.deepEqual(s.writes,[['/api/usage/id-codex/codex-reset-credits',{},'http://127.0.0.1:20128']])
})

test('eligibility, cooldown, grant changes, unknown responses and rejected credits fail closed',async t=>{
  const result={resetCredits:claude(),quotas:{weekly:{total:100,used:100}}}
  const s=await setup(t,[account('claude')],{'id-claude':result})
  const offer=redeem(await s.call())
  result.resetCredits.grants[0].usableNow=false
  assert.equal((await s.call(offer)).status,'ineligible')
  for(const update of [{cooldownUntil:future},{availableCount:0},{nextGrantId:'../id'},
    {grants:[{...claude().grants[0],endsAt:Date.now()-1}]},{grants:[]},{grants:undefined},
    {grants:[{...claude().grants[0],usableNow:undefined}]}]) {
    result.resetCredits={...claude(),...update}
    assert.equal((await s.call({refresh:true})).reset.ticket,undefined)
  }
  assert.equal(s.writes.length,0)
  result.resetCredits=claude()
  s.failure=true
  assert.equal((await s.call(redeem(await s.call({refresh:true})))).status,'unconfirmed')
  s.drop=true
  assert.equal((await s.call(redeem(await s.call()))).status,'unconfirmed')
  s.drop=false;s.refusal=409
  assert.equal((await s.call(redeem(await s.call()))).status,'refused')
  s.rows=[account('codex')];s.usage['id-codex']={quotas:result.quotas}
  assert.equal((await s.call(redeem(await s.call()))).status,'noCredit')
  assert.equal(s.writes.length,4)
})

test('automatic reset expires the cached window; reset offers cannot outlive five minutes or changed credits',async t=>{
  const now=Date.now()
  t.mock.timers.enable({apis:['Date'],now})
  const data={quotas:{session:{remainingPercentage:0,resetAt:now+2000}},resetCredits:{availableCount:1}}
  const s=await setup(t,[account('codex')],{'id-codex':data})
  const first=await s.call()
  assert.equal(first.session.pct,0)
  t.mock.timers.tick(3000)
  data.quotas.session={remainingPercentage:100,resetAt:future}
  const renewed=await s.call()
  assert.equal(renewed.session.pct,100)
  assert.equal((await s.call(redeem(first))).status,'stale')
  s.credits=2
  assert.equal((await s.call(redeem(renewed))).status,'stale')
  const ticket=redeem(await s.call())
  s.credits=1
  t.mock.timers.tick(300001)
  assert.equal((await s.call(ticket)).status,'stale')
  assert.deepEqual(s.writes,[])
})

test('client store shares selection, pause, forced refresh and reset result across both DSH slots',{timeout:10000},async t=>{
  const windowEnd=Date.now()+60000
  let clock=Date.now()
  const s=await setup(t,[account('qwen'),account('codex',2)],{
    'id-qwen':{quotas:{daily:{remainingPercentage:0,resetAt:windowEnd}}},
    'id-codex':{resetCredits:{availableCount:1},quotas:{session:{used:9,total:10}}},
  })
  const slots=[],visibility=new EventTarget()
  const window={crypto,location:{protocol:'dsh-app:',hostname:'app'},__ModuleLoader__:{load:({factory})=>{
    factory(()=>({})).apply({slots:{inject:(_,fn)=>fn(),register:opts=>slots.push(opts)}})
  }}}
  runInNewContext(readFileSync(new URL('../lib/client.js',import.meta.url),'utf8'),{window,document:visibility,Date:{now:()=>clock},
    fetch:(_,init)=>s.fetch(init),AbortController,clearTimeout,setTimeout})
  const monitor=slots[0].inject().monitor
  assert.equal(monitor,slots[1].inject().monitor)
  let done
  const wait=()=>new Promise(resolve=>{done=resolve})
  const off=monitor.subscribe(()=>{if(!monitor.get().busy) done?.()})
  t.after(off)
  await wait()
  assert.equal(monitor.get().info.provider,'qwen')
  visibility.hidden=true
  visibility.dispatchEvent(new Event('visibilitychange'))
  clock=windowEnd+2000
  s.usage['id-qwen'].quotas.daily={remainingPercentage:100,resetAt:future}
  visibility.hidden=false
  visibility.dispatchEvent(new Event('visibilitychange'))
  await wait()
  assert.equal(s.requests.at(-1)[1],'/api/usage/id-qwen?force=1')
  assert.equal(monitor.get().info.quotas[0].pct,100)
  monitor.refresh(2);await wait()
  assert.equal(monitor.get().info.provider,'codex')
  assert.equal(s.writes.length,0)
  await monitor.reset('forged')
  assert.equal(s.writes.length,0)
  const submitted=monitor.reset(monitor.get().info.reset.ticket)
  off()
  await submitted
  assert.equal(monitor.get().outcome,'reset')
  assert.equal(monitor.get().busy,false)
  assert.equal(monitor.get().info.reset.status,'noCredit')
  assert.equal(s.requests.at(-1)[1],'/api/usage/id-codex?force=1')
  t.after(monitor.subscribe(()=>{if(!monitor.get().busy) done?.()}))
  monitor.pause()
  assert.equal(monitor.get().paused,true)
  monitor.refresh();await wait()
  assert.equal(monitor.get().info.provider,'codex')
})
