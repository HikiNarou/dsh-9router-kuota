// The DSH client provides React, session projections and the document portal.
window.__ModuleLoader__.load({
  id: 'dsh-9router-kuota',
  factory(require) {
    const R = require('react')
    const h = R.createElement
    const fiveMinutes = 300000
    const errors = {
      owner: 'Ringkasan hanya tersedia untuk pemilik DSH.',
      offline: '9Router tidak merespons. Periksa port 20128, lalu klik Segarkan.',
      empty: 'Tidak ada koneksi aktif di 9Router.',
      changed: 'Koneksi yang dipilih sudah tidak aktif. Pilih akun lain.',
      login: 'Hubungkan dashboard lokal untuk melihat sisa kuota.',
      denied:'Login ditolak. Periksa sandi dashboard 9Router.',
      setup:'Selesaikan pengaturan sandi di dashboard 9Router, lalu klik Segarkan.',
      sso:'Mode SSO memerlukan login langsung di dashboard. Gunakan tombol Kuota.',
      unsupported:'Versi 9Router ini belum mendukung login dari indikator. Gunakan tombol Kuota.',
      provider:'9Router tidak dapat membaca kuota. Periksa koneksi akun di dashboard.',
      invalid:'Periksa data login dan coba lagi.',
      busy: '9Router sedang sibuk. Coba segarkan nanti.',
      missing: '9Router belum melaporkan sisa kuota untuk akun ini.',
      unavailable: 'Ringkasan belum tersedia. Coba buka Kuota.',
    }
    const short = {login:'Hubungkan',denied:'Coba lagi',setup:'Atur sandi',sso:'SSO',provider:'Cek akun',offline:'Offline',empty:'Tanpa akun',busy:'Sibuk',missing:'Belum ada',changed:'Pilih akun'}
    const resetNotes={
      automatic:'9Router tidak menyediakan reset manual untuk koneksi ini.',
      unknown:'Hak reset belum dilaporkan oleh 9Router.',
      noCredit:'Tidak ada kredit reset tersisa.',
      ineligible:'Kredit belum bisa digunakan. Periksa syaratnya di Quota Tracker.',
      stale:'Data akun atau kredit berubah. Periksa kembali sebelum mengonfirmasi.',
      refused:'Penyedia menolak reset. Periksa syarat di Quota Tracker.',
      unsupported:'Versi 9Router ini tidak menyediakan fitur reset tersebut.',
      reset:'Penyedia mengonfirmasi reset kuota.',
      unconfirmed:'Hasil reset belum pasti. Periksa kredit di dashboard sebelum mencoba lagi.',
    }
    const providers=new Map(Object.entries({codex:'Codex',claude:'Claude Code',kimi:'Kimi AI',qwen:'Qwen',
      'qwen-code':'Qwen Code','gemini-cli':'Gemini CLI',github:'GitHub Copilot',deepseek:'DeepSeek',openrouter:'OpenRouter'}))
    const providerName=p=>providers.get(p) || (p?p[0].toUpperCase()+p.slice(1):'')
    const accountLabel=(account,index)=>index+'. '+providerName(account.provider)+' · '+(account.mask?account.mask+' ':'')+'#'+account.ref.slice(0,6)
    function period(name,provider) {
      if (name==='session (5h)' || (name==='session' && provider==='codex')) return '5 jam'
      if (name==='weekly' || name==='weekly (7d)') return 'Mingguan'
      if (name==='session') return 'Sesi'
      return name.replaceAll('_',' ')
    }
    const time = ms => new Date(ms).toLocaleTimeString('id-ID', {hour:'2-digit',minute:'2-digit'})
    const when = ms => new Date(ms).toLocaleString('id-ID', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
    const exact = n => n.toLocaleString('id-ID',{maximumFractionDigits:8})
    const stop = e => e.stopPropagation()
    function quota(value) {
      if (!value || (value.reset && value.reset <= Date.now())) {
        return {label:'—',tone:'none',pct:null,reset:''}
      }
      const reset=value.reset ? when(value.reset) : ''
      const amount=n=>exact(n)+(value.unit?' '+value.unit:'')
      if (!Number.isFinite(value.pct)) {
        const label=value.unlimited?'Tanpa batas':Number.isFinite(value.balance)?amount(value.balance):
          Number.isFinite(value.left)?amount(value.left):Number.isFinite(value.used)?'Terpakai '+amount(value.used):'—'
        return {label,tone:'none',pct:null,reset,detail:value.unlimited && value.used>0?'Terpakai '+amount(value.used):''}
      }
      const pct = value.pct
      const label = pct > 0 && pct < 0.1 ? '<0,1%' : pct > 99.9 && pct < 100 ? '>99,9%' :
        pct.toLocaleString('id-ID',{maximumFractionDigits:1}) + '%'
      const detail=value.total>0 && Number.isFinite(value.left) && (value.total!==100 || value.unit)?
        exact(value.left)+' / '+amount(value.total):''
      return {label,pct,tone:pct<=10?'low':pct<=25?'warn':'good',reset,detail}
    }
    function sessionTokens(usage) {
      if (!usage) return null
      const buckets = [usage.uncachedInputTokens,usage.cacheReadTokens,usage.cacheWriteTokens,usage.outputTokens]
      if (!buckets.every(n => Number.isFinite(n) && n >= 0)) return null
      const input = buckets[0] + buckets[1] + buckets[2], output = buckets[3]
      return input + output ? {input,output,total:input+output} : null
    }

    // Per-view, memory-only handle. No router cookie is sent to the renderer.
    function createMonitor() {
      const listeners=new Set()
      const bytes=window.crypto.getRandomValues(new Uint8Array(16))
      const view=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
      let state={info:null,busy:false,paused:false,connected:false,action:''}
      let page=1,ref,next=0,timer,active,resetDue=Infinity
      const get=()=>state
      function change(delta) {
        state={...state,...delta}
        for (const notify of listeners) notify()
      }
      function cancel() {
        clearTimeout(timer)
        active?.abort()
        active=null
      }
      function schedule() {
        clearTimeout(timer)
        if(!listeners.size || active || state.paused || document.hidden || !Number.isFinite(next)) return
        // The upstream quota cache can outlive the current window.
        timer=setTimeout(()=>load('summary','',Date.now()>=resetDue),Math.max(0,next-Date.now()))
      }
      async function load(action='summary',password='',refresh=false,ticket) {
        if (!listeners.size || active || (action==='summary' && (state.paused || document.hidden))) return
        const controller=new AbortController()
        active=controller
        clearTimeout(timer)
        change({busy:true,action,outcome:null})
        async function post(payload) {
          const res=await fetch('api/r9kuota.summary',{
            method:'POST',signal:controller.signal,cache:'no-store',redirect:'error',
            headers:{'Content-Type':'application/json',Accept:'application/json'},
            body:JSON.stringify({view,...payload}),
          })
          return res.status===403?{status:'owner'}:res.json()
        }
        let info,outcome
        if (action==='reset') {
          try { outcome=(await post({action,ref,ticket,confirmed:true}))?.status || 'unconfirmed' }
          catch { outcome='unconfirmed' }
          if (active!==controller) return
          action='summary'
          refresh=true
          change({outcome,info:null})
        }
        try {
          const request=post({action,page,ref,refresh,...(action==='connect'?{password}:{})})
          password=''
          info=await request
          if(typeof info?.status!=='string') info={status:'unavailable'}
        } catch { info={status:'offline'} }
        if(active!==controller) return
        active=null
        if(Number.isSafeInteger(info.index)) page=info.index
        if (info.ref) ref=info.ref
        if (['empty','changed','login'].includes(info.status)) {ref=undefined;page=1}
        const now=Date.now()
        next=['login','owner','busy','denied','setup','sso','unsupported','invalid'].includes(info.status)
          ? Infinity : now+fiveMinutes
        resetDue=Infinity
        for (const ms of [...(info.quotas||[]).map(win=>win.reset),info.reset?.until]) {
          if(ms>now) resetDue=Math.min(resetDue,ms)
        }
        next=Math.min(next,resetDue+1000)
        change({busy:false,action:'',info,outcome,connected:info.connected??state.connected})
        schedule()
      }
      function subscribe(fn) {
        listeners.add(fn)
        if(listeners.size===1) {
          document.addEventListener('visibilitychange',schedule)
          schedule()
        }
        return ()=>{
          listeners.delete(fn)
          if(!listeners.size) {
            document.removeEventListener('visibilitychange',schedule)
            // A submitted reset may already have spent a credit. Finish its readback even with the panel closed.
            if(state.action==='reset') return
            cancel()
            if(state.busy) state={...state,busy:false,action:''}
          }
        }
      }
      function refresh(index) {
        if(state.busy) return
        cancel()
        if(index!==undefined) {
          ref=state.info?.accounts?.[index-1]?.ref
          page=index
        }
        next=0
        change({paused:false,info:index===undefined?state.info:null})
        if(document.hidden) schedule()
        else load('summary','',true)
      }
      function pause() {
        if(state.busy) return
        cancel()
        change({busy:false,action:'',paused:true,info:null,outcome:null})
      }
      function connect(password) {
        if (state.busy || !password || !localApp()) return
        page=1
        ref=undefined
        return load('connect',password)
      }
      function disconnect() {
        if(state.busy) return
        page=1
        ref=undefined
        change({paused:false,info:null})
        return load('disconnect')
      }
      function reset(ticket) {
        if (!ticket || ticket!==state.info?.reset?.ticket || state.busy || state.paused || !localApp()) return
        return load('reset','',false,ticket)
      }
      return {get,subscribe,refresh,pause,connect,disconnect,reset}
    }
    function localApp() {
      const {protocol,hostname}=window.location
      return (protocol==='dsh-app:' && hostname==='app') ||
        (['http:','https:'].includes(protocol) && ['127.0.0.1','localhost','[::1]'].includes(hostname))
    }
    const paths = {
      close:'M5 5l14 14M5 19L19 5',
      previous:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6',
      refresh:'M20 10a8 8 0 1 0-1.3 7M20 4v6h-6',
      lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
      external:'M6 18L18 6M7 6h11v11',
      pause:'M8 5v14M16 5v14',play:'M7 4v16l12-8z',
      down:'M6 9l6 6 6-6',
    }
    function icon(name,size=14) {
      return h('svg', {width:size,height:size,viewBox:'0 0 24 24','aria-hidden':true,fill:'none',
        stroke:'currentColor',strokeWidth:1.9,strokeLinecap:'round',strokeLinejoin:'round'},
        h('path',{d:paths[name]}))
    }
    function btn(label,children,click,cls='',disabled=false) {
      return h('button',{type:'button',className:'r9-btn '+cls,'aria-label':label,title:label,
        disabled,onClick:click},children)
    }
    function Meter({name,value}) {
      return h('div',{className:'r9-meter','data-tone':value.tone},
        h('div',{className:'r9-row'},h('span',{className:'r9-spacer'},name),
          h('b',null,value.label)),
        value.pct!==null && h('div',{className:'r9-track'},h('div',{style:{width:value.pct+'%'}})),
        (value.detail || value.reset) && h('div',{className:'r9-row r9-note'},
          h('span',{className:'r9-spacer'},value.detail),value.reset && h('span',null,'Reset '+value.reset)))
    }
    function Reset({state,monitor}) {
      const {info,busy,action,outcome}=state
      const [confirm,setConfirm]=R.useState(null)
      const reset=info?.reset, ticket=reset?.ticket
      const ready=ticket && localApp()
      const asking=ready && confirm===ticket
      const note=reset?.status==='cooldown'?'Bisa dicek lagi '+when(reset.until):resetNotes[reset?.status]
      return h(R.Fragment,null,
        reset && h('div',{className:'r9-usage'},
          h('div',{className:'r9-row'},
            h('strong',{className:'r9-spacer'},'Reset kuota'),
            reset.count!=null && h('span',null,exact(reset.count)+' kredit'),
            ready && !asking && btn('Reset kuota','Reset',()=>setConfirm(ticket),'',busy)),
          note && h('div',{className:'r9-note'},note),
          !ready && reset.status==='ready' && h('div',{className:'r9-note'},'Segarkan dari DSH lokal untuk memeriksa hak reset.'),
          asking && h('div',{className:'r9-confirm',role:'group','aria-label':'Konfirmasi reset'},
            h('div',{role:'alert'},'Gunakan 1 kredit reset untuk akun '+accountLabel(info,info.index)+'? Tindakan ini tidak bisa dibatalkan.'),
            h('div',{className:'r9-row r9-actions'},
              btn('Batalkan reset','Batal',()=>setConfirm(null),'',busy),
              btn('Gunakan 1 kredit reset',action==='reset'?'Mereset…':'Gunakan 1 kredit',()=>monitor.reset(ticket),'r9-login',busy)))),
        outcome && h('div',{className:'r9-note r9-feedback',role:'status'},resetNotes[outcome]||errors[outcome]||'Reset tidak diterapkan. Cek kembali di dashboard.'))
    }
    // This is a separate password control, outside the prompt's editable surface.
    // Neither React state nor persistent storage contains the password.
    function Connection({state,monitor}) {
      const [editing,setEditing]=R.useState(false)
      const field=R.useRef(null)
      const {busy,info,connected,paused,action}=state
      const needsLogin=['login','denied','invalid'].includes(info?.status)
      R.useEffect(()=>{
        if(connected || paused || (!needsLogin && !busy)) setEditing(false)
      },[connected,paused,needsLogin,busy])
      R.useEffect(()=>{ if(editing && !busy) field.current?.focus({preventScroll:true}) },[editing,busy])
      function submit() {
        if(!field.current || busy) return
        if(!field.current.value) {field.current.focus();return}
        const value=field.current.value
        field.current.value=''
        monitor.connect(value)
      }
      if(connected) return h('div',{className:'r9-row r9-connected'},
        h('span',{className:'r9-spacer'},'9Router terhubung'),
        btn('Putuskan koneksi plugin','Putuskan',()=>monitor.disconnect(),'r9-link',busy))
      if(!needsLogin || paused) return null
      if(!localApp()) return h('div',{className:'r9-note'},'Hubungkan dari DSH Desktop di komputer yang menjalankan 9Router.')
      if(!editing) return btn('Hubungkan 9Router','Hubungkan 9Router',()=>setEditing(true),'r9-connect',busy)
      return h('div',{className:'r9-form',onPointerDown:stop,onPaste:stop,onKeyDown:stop},
        h('label',null,'Kata sandi dashboard 9Router',
          h('input',{type:'password',ref:field,autoComplete:'off',maxLength:1024,
            placeholder:'Kata sandi lokal',disabled:busy,spellCheck:false,'aria-label':'Kata sandi dashboard 9Router',
            onKeyDown:e=>{
              stop(e)
              if(e.key==='Enter' && !e.nativeEvent.isComposing){ e.preventDefault();submit() }
            }})),
        h('div',{className:'r9-note'},'Gunakan sandi 9Router di 127.0.0.1:20128. Sesi hanya disimpan di memori.'),
        h('div',{className:'r9-row r9-actions'},
          btn('Batal','Batal',()=>setEditing(false),'',busy),
          btn('Masuk ke 9Router',action==='connect'?'Masuk…':'Masuk',submit,'r9-login',busy)))
    }
    function Details({monitor,state,tokens,openPage,onDone}) {
      const [hint,setHint] = R.useState('')
      const {info,busy,paused} = state
      const i=info?.index, n=info?.total, ok=info?.status === 'ok'
      const go = target => {
        const url = 'http://localhost:20128/dashboard/' + target
        if (openPage(url)) {setHint('');onDone?.()}
        else setHint('Buka sesi dan aktifkan Browser DSH. Ctrl+T → '+url)
      }
      const status = paused ? 'Pemantauan dijeda.' : state.action==='connect'?'Menghubungkan 9Router…':
        state.action==='reset' && !state.outcome?'Menunggu konfirmasi dari penyedia…':busy || !info ? 'Memeriksa kuota…' :
        ok ? 'Dicek '+time(info.at)+' · tiap 5 menit' : errors[info.status] || errors.unavailable
      return h(R.Fragment,null,
        h('div',{className:'r9-row r9-account'},
          h('span',{className:'r9-spacer',title:'Urutan prioritas akun aktif di 9Router'},
            'Sisa kuota'+(n>1?' · '+i+'/'+n:'')),
          n>1 && btn('Akun sebelumnya',icon('previous'),()=>monitor.refresh(i-1),'r9-mini',paused||busy||i<=1),
          n>1 && btn('Akun berikutnya',icon('next'),()=>monitor.refresh(i+1),'r9-mini',paused||busy||i>=n),
          !paused && btn('Segarkan',icon('refresh'),()=>monitor.refresh(),'r9-mini',busy),
          btn(paused?'Lanjutkan pemantauan':'Jeda pemantauan',icon(paused?'play':'pause'),
            ()=>paused?monitor.refresh():monitor.pause(),'r9-mini',busy)),
        info?.accounts?.length>0 && h('select',{className:'r9-select','aria-label':'Provider dan akun aktif',value:i||'',disabled:busy,
          onChange:e=>monitor.refresh(Number(e.target.value))},
          !i && h('option',{value:'',disabled:true},'Pilih akun'),
          info.accounts.map((account,pos)=>h('option',{key:account.ref,value:pos+1},accountLabel(account,pos+1)))),
        ok && h('div',{className:'r9-meters'},info.quotas.map((win,pos)=>h(Meter,{key:pos,name:period(win.name,info.provider),value:quota(win)}))),
        info?.usage && h('div',{className:'r9-usage'},h('strong',null,'Pemakaian 9Router hari ini'),
          h('div',{className:'r9-note'},exact(info.usage.requests)+' permintaan · '+exact(info.usage.tokens)+' token')),
        h('div',{className:'r9-note',role:'status'},status),
        busy && h('progress',{'aria-label':status,className:'r9-progress'}),
        h(Reset,{monitor,state}),
        h(Connection,{state,monitor}),
        tokens && h('div',{className:'r9-usage'},
          h('div',{className:'r9-row'},h('span',{className:'r9-spacer'},'Token sesi DSH'),h('b',null,exact(tokens.total))),
          h('div',{className:'r9-note',title:'Input termasuk token cache'},
            'Masuk '+exact(tokens.input)+' · Keluar '+exact(tokens.output))),
        h('div',{className:'r9-row r9-actions'},
          btn('Buka Quota Tracker',h(R.Fragment,null,'Kuota',icon('external',13)),()=>go('quota')),
          btn('Buka Usage',h(R.Fragment,null,'Usage',icon('external',13)),()=>go('usage'))),
        hint && h('div',{className:'r9-note r9-hint',role:'status'},hint))
    }

    // Column widths and the right-hand Browser can change without a window resize.
    // Reposition only while the popover is open, and never touch the draft editor.
    function Popover({anchor,close,id,keyboard,...options}) {
      const ref=R.useRef(null)
      R.useLayoutEffect(()=>{
        const panel=ref.current, target=anchor.current
        if (!panel || !target) return
        const doc=target.ownerDocument, win=doc.defaultView
        const outside=e=>{
          if (!panel.contains(e.target) && !target.contains(e.target)) close(false)
        }
        let frame, last=''
        const place=()=>{
          const b=target.getBoundingClientRect()
          if (!b.width || !b.height || !target.isConnected) {close(false);return}
          const w=win.innerWidth, h=win.innerHeight
          const width=panel.offsetWidth, height=panel.offsetHeight
          const left=Math.max(10,Math.min(w-width-10,b.left+(b.width-width)/2))
          const top=b.top-8-height>=10 ? b.top-8-height :
            b.bottom+8+height<=h-10 ? b.bottom+8 : Math.max(10,Math.min(h-height-10,b.top-8-height))
          const pos=Math.round(left)+'px,'+Math.round(top)+'px'
          if (last!==pos) {
            panel.style.left=Math.round(left)+'px'
            panel.style.top=Math.round(top)+'px'
            last=pos
          }
          frame=win.requestAnimationFrame(place)
        }
        place()
        if (keyboard) panel.querySelector('button')?.focus({preventScroll:true})
        doc.addEventListener('pointerdown',outside,true)
        doc.addEventListener('focusin',outside,true)
        return ()=>{
          win.cancelAnimationFrame(frame)
          doc.removeEventListener('pointerdown',outside,true)
          doc.removeEventListener('focusin',outside,true)
        }
      },[anchor,close,keyboard])
      return h('section',{ref,id,role:'dialog','aria-label':'Kuota 9Router',className:'r9-root r9-popup',
        onMouseDown:stop,onClick:stop,onPointerDown:stop,onKeyDown:stop},
        h('div',{className:'r9-row r9-header'},
          h('strong',{className:'r9-spacer'},'9Router'),
          btn('Tutup detail kuota',icon('close',16),()=>close(true),'r9-mini r9-plain')),
        h(Details,{...options,onDone:()=>close(false)}))
    }
    function Mini({wide,small,value}) {
      return h('span',{className:'r9-mini-meter','data-tone':value.tone},
        value.pct!==null && h('svg',{'aria-hidden':true,width:13,height:13,viewBox:'0 0 16 16',fill:'none',strokeWidth:2.5},
          h('circle',{cx:8,cy:8,r:6,stroke:'var(--r9-track)'}),
          h('circle',{cx:8,cy:8,r:6,stroke:'var(--r9-color)',transform:'rotate(-90 8 8)',pathLength:100,
            strokeDasharray:value.pct+' 100',strokeLinecap:'butt'})),
        h('span',{className:'r9-long'},wide),
        h('span',{className:'r9-short'},small),
        h('b',null,value.label))
    }
    function Prompt({monitor,openPage,useDocumentPortal,useProjection,sessionId}) {
      const Portal=useDocumentPortal()
      const tokens=sessionTokens(useProjection('tokenUsage'))
      const state=R.useSyncExternalStore(monitor.subscribe,monitor.get)
      const [open,show]=R.useState(false)
      const anchor=R.useRef(null), keyboard=R.useRef(false)
      const id=R.useId()
      const close=R.useCallback(focus=>{
        show(false)
        if (focus) anchor.current?.focus({preventScroll:true})
      },[])
      R.useEffect(()=>{show(false)},[sessionId])
      const {info,paused,busy}=state
      const ok=info?.status==='ok'
      const meters=(info?.quotas||[]).slice(0,2).map(win=>({name:period(win.name,info.provider),value:quota(win)}))
      const note=paused?'Dijeda':busy || !info?'Memeriksa…':short[info.status]||'Kuota'
      const label='9Router · '+(info?.provider?providerName(info.provider)+' · ':'')+(ok ? 'Sisa kuota: '+meters.map(m=>m.name+' '+m.value.label+(m.value.reset?' · Reset '+m.value.reset:'')).join(', ') :
        paused || busy || !info ? note : errors[info.status]||errors.unavailable)
      const title=[label,info?.total>1?'Akun '+info.index+'/'+info.total:'',
        tokens?'Token sesi DSH '+exact(tokens.total):'','Klik untuk detail'].filter(Boolean).join(' · ')
      function toggle(e) {
        e.stopPropagation()
        keyboard.current=e.detail===0
        show(!open)
      }
      return h(R.Fragment,null,h('style',null,css),
        h('button',{ref:anchor,type:'button','aria-haspopup':'dialog','aria-expanded':open,
          'aria-controls':open?id:undefined,'aria-label':title,title,
          className:'r9-root r9-chip','data-r9-prompt':'','data-mode':ok?'values':'message',
          onClick:toggle,onMouseDown:e=>{if(e.button===0)e.preventDefault();stop(e)}},
          h('span',{className:'r9-brand'},'9R'),
          info?.provider && h('span',{className:'r9-left-label'},providerName(info.provider)),
          ok ? meters.map(({name,value},pos)=>h(Mini,{key:pos,wide:name,
            small:name==='5 jam'?'5j':name==='Mingguan'?'Mgg':name,value})) :
            h('span',{className:'r9-message'},
              info?.status==='login' && icon('lock',13),
              h('span',null,note)),
          h('span',{className:'r9-caret'},icon('down',12))),
        open && h(Portal,{onKeyDownCapture:e=>{
          if (e.key==='Escape' && !e.isComposing) {
            e.stopPropagation()
            e.preventDefault()
            close(!anchor.current?.ownerDocument.activeElement?.isContentEditable)
          }
        }},h(Popover,{anchor,close,id,keyboard:keyboard.current,monitor,state,tokens,openPage})))
    }
    function SidebarDetails({monitor,openPage}) {
      const state=R.useSyncExternalStore(monitor.subscribe,monitor.get)
      return h(Details,{monitor,state,openPage})
    }
    function Sidebar({wide,monitor,openPage}) {
      const [expanded,expand]=R.useState(false)
      const [hint,setHint]=R.useState('')
      const go=target=>{
        const url='http://localhost:20128/dashboard/'+target
        setHint(openPage(url)?'':'Buka sesi dan aktifkan Browser DSH. Ctrl+T → '+url)
      }
      if (!wide) return h('div',{className:'r9-root'},h('style',null,css),
        btn(hint||'9Router · Kuota',hint?'Ctrl+T':'9R',()=>go('quota'),'r9-square'),
        hint && h('span',{role:'status',className:'r9-sr'},hint))
      return h('section',{'aria-label':'9Router',className:'r9-root r9-sidebar'},
        h('style',null,css),
        h('div',{className:'r9-row r9-header'},
          h('strong',{className:'r9-spacer'},'9Router'),
          btn(expanded?'Tutup detail sidebar':'Cek sisa kuota 9Router',expanded?'Tutup':'Cek sisa',
            ()=>{setHint('');expand(!expanded)})),
        expanded ? h(SidebarDetails,{monitor,openPage}) :
          h('div',{className:'r9-row r9-actions'},
            btn('Buka Quota Tracker',h(R.Fragment,null,'Kuota',icon('external',13)),()=>go('quota')),
            btn('Buka Usage',h(R.Fragment,null,'Usage',icon('external',13)),()=>go('usage'))),
        hint && h('div',{className:'r9-note r9-hint',role:'status'},hint))
    }
    const css = `
.r9-root{
  --r9-ink:var(--dsw-alias-label-primary);
  --r9-dim:var(--dsw-alias-label-secondary);
  --r9-edge:var(--dsw-alias-border-l2);
  --r9-tint:color-mix(in srgb,var(--r9-ink) 6%,transparent);
  --r9-track:color-mix(in srgb,var(--r9-ink) 12%,transparent);
  color:var(--r9-ink);font:inherit;font-size:12px;line-height:1.4;box-sizing:border-box;
  font-variant-numeric:tabular-nums;letter-spacing:normal
}
.r9-root [data-tone=good]{--r9-color:var(--dsw-alias-state-success-primary)}
.r9-root [data-tone=warn]{--r9-color:var(--dsw-alias-state-warn-primary)}
.r9-root [data-tone=low]{--r9-color:var(--dsw-alias-state-error-primary)}
.r9-root [data-tone=none]{--r9-color:transparent}
.r9-root b,.r9-root strong{font-weight:600}
.r9-root .r9-btn,.r9-root.r9-chip{
  cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
  flex:none;white-space:nowrap;user-select:none;border:0;outline-offset:2px;
  font-family:inherit;line-height:16px;font-weight:500;color:var(--r9-ink);background:var(--r9-tint);
  border-radius:7px;margin:0;padding:5px 8px;gap:4px;font-size:12px
}
.r9-root .r9-btn:hover:enabled,.r9-root.r9-chip:hover,.r9-root.r9-chip[aria-expanded=true]{
  background:color-mix(in srgb,var(--r9-ink) 9%,transparent)
}
.r9-root .r9-btn:focus-visible,.r9-root.r9-chip:focus-visible,.r9-root .r9-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary)}
.r9-root .r9-btn:disabled{opacity:.38;cursor:default}
.r9-root .r9-mini{height:24px;width:24px;padding:0}
.r9-root .r9-square{height:32px;width:36px;padding:0;font-size:11px}
.r9-root .r9-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.r9-root .r9-plain{background:none}
.r9-root.r9-chip{
  gap:8px;padding:0 8px;height:28px;border-radius:14px;font-size:11px;background:transparent;
  border:1px solid var(--r9-edge);font-variant-numeric:tabular-nums;
}
.r9-root .r9-brand{font-size:11px;font-weight:700;letter-spacing:-.3px}
.r9-root .r9-left-label{color:var(--r9-dim);max-width:9ch}
.r9-root .r9-left-label,.r9-mini-meter :is(.r9-long,.r9-short,b){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.r9-mini-meter .r9-long{max-width:9ch}
.r9-mini-meter .r9-short{max-width:4ch}
.r9-mini-meter b{max-width:10ch}
.r9-root .r9-mini-meter,.r9-root .r9-message,.r9-root .r9-caret{
  color:var(--r9-dim);display:inline-flex;align-items:center;gap:4px;
}
.r9-root .r9-mini-meter b{color:var(--r9-ink)}
.r9-root .r9-short{display:none}
.r9-root .r9-caret{margin-left:-4px}
.r9-root.r9-popup{
  position:fixed;z-index:1200;top:0;left:0;max-width:calc(100vw - 20px);width:324px;
  max-height:calc(100dvh - 22px);padding:13px 15px 15px;overflow:auto;
  border:1px solid var(--r9-edge);border-radius:16px;
  background:var(--dsw-alias-bg-overlay);backdrop-filter:blur(20px);
  box-shadow:0 8px 32px var(--r9-track);color:var(--r9-ink)
}
.r9-root.r9-sidebar{width:100%;min-width:0;max-height:55dvh;overflow:auto;border-top:1px solid var(--r9-edge);padding:8px 5px}
.r9-root .r9-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.r9-root .r9-spacer{flex:1;min-width:0}
.r9-root .r9-header strong{font-size:13px}
.r9-popup .r9-header strong{font-size:14px}
.r9-root .r9-account{margin:8px 0 4px;font-size:12px;font-weight:500}
.r9-root .r9-select{box-sizing:border-box;width:100%;max-width:100%;padding:6px 8px;border:1px solid var(--r9-edge);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--r9-ink);font:inherit}
.r9-root .r9-meters{max-height:35dvh;overflow:auto;overscroll-behavior:contain}
.r9-root .r9-meter{margin:10px 0;overflow-wrap:anywhere}
.r9-root .r9-progress{display:block;width:100%;height:4px;margin-top:5px;accent-color:var(--dsw-alias-brand-primary)}
.r9-root .r9-confirm{margin-top:6px;padding:8px;border-radius:8px;background:var(--r9-tint);overflow-wrap:anywhere}
.r9-root .r9-confirm button{flex:auto;white-space:normal}
.r9-root .r9-note.r9-feedback{color:var(--r9-ink);font-weight:500}
.r9-root .r9-track{height:5px;background:var(--r9-track);border-radius:5px;margin-top:5px}
.r9-root .r9-track>div{background:var(--r9-color);height:100%;border-radius:5px}
.r9-root .r9-note{color:var(--r9-dim);font-size:11px;line-height:1.5;margin-top:4px}
.r9-root .r9-hint{user-select:text;overflow-wrap:anywhere}
.r9-root .r9-usage{border-top:1px solid var(--r9-edge);margin-top:10px;padding-top:9px}
.r9-root .r9-actions{margin-top:9px;gap:6px}
.r9-root .r9-actions button{flex:1;min-width:0}
.r9-popup .r9-actions button{height:30px}
.r9-root .r9-form{margin-top:10px;font-size:12px}
.r9-root .r9-form label{display:block;font-weight:500;color:var(--r9-ink)}
.r9-root .r9-form input{
  display:block;width:100%;box-sizing:border-box;height:32px;line-height:18px;padding:6px 9px;
  border:1px solid var(--r9-track);background:var(--r9-tint);color:var(--r9-ink);
  border-radius:7px;outline-offset:1px;margin:5px 0;font:inherit;user-select:text
}
.r9-root .r9-form input:focus{outline:2px solid var(--dsw-alias-brand-primary)}
.r9-root .r9-btn.r9-connect,.r9-root .r9-btn.r9-login{
  background:var(--r9-ink);color:var(--dsw-alias-bg-base);min-height:31px
}
.r9-root .r9-btn.r9-connect{margin-top:9px;width:100%}
.r9-root .r9-btn.r9-connect:hover:enabled,.r9-root .r9-btn.r9-login:hover:enabled{
  background:var(--r9-ink);filter:brightness(1.1)
}
.r9-root .r9-connected{font-size:11px;color:var(--r9-dim);margin-top:5px}
.r9-root .r9-connected .r9-spacer::before{content:'';display:inline-block;vertical-align:1px;border-radius:50%;width:6px;height:6px;background:var(--dsw-alias-state-success-primary);margin-right:5px}
.r9-root .r9-connected .r9-link{font-size:11px;color:var(--r9-ink);padding:3px 6px}
@container (max-width:780px){
  .r9-chip .r9-long{display:none}
  .r9-chip .r9-short{display:inline}
  .r9-root.r9-chip{gap:6px}
}
@container (max-width:660px){
  .r9-chip .r9-caret,.r9-chip .r9-mini-meter svg{display:none}
  .r9-root.r9-chip{gap:5px;padding:0 6px}
}
@container (max-width:540px){
  .r9-chip .r9-mini-meter+.r9-mini-meter{display:none}
  .r9-chip .r9-left-label{max-width:6ch}
  .r9-chip .r9-short{font-size:10px}
  .r9-chip .r9-mini-meter{gap:3px}
  .r9-chip .r9-mini-meter b{font-size:11px}
}
@container (max-width:390px){
  .r9-chip .r9-message{font-size:10px}
  .r9-root.r9-chip{gap:4px;padding:0 5px}
}
@container (max-width:290px){
  .r9-chip .r9-short,.r9-chip .r9-left-label{display:none}
}
`
    return {
      inject:['slots','sidebarRight','sidebarRightTabs'],
      apply(ctx) {
        const monitor=createMonitor()
        function openPage(url) {
          try {
            if (!ctx.sidebarRightTabs.get('browser')) return false
            ctx.sidebarRight.openTab('browser',{params:{url},revealIfOpened:false})
            return true
          } catch { return false }
        }
        const inject=()=>({monitor,openPage})
        ctx.slots.inject('sidebar.footer.action',()=>ctx.slots.register({
          name:'sidebar.footer.action',id:'r9kuota',order:70,label:'9Router',inject,
        },Sidebar))
        ctx.slots.inject('conversation.input.right',()=>ctx.slots.register({
          name:'conversation.input.right',id:'r9kuota-prompt',order:20,label:'9Router',inject,
        },Prompt))
      },
    }
  },
})
