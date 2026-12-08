import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../integrations/supabase/client';
import { approvalMessage, displayPhone, normalizePhone, type Approval, type PendingPage } from './model';
import './style.css';

async function rpc<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const response = await (supabase as any).rpc('quick_approvals', { p_action: action, p_data: data });
  if (response.error) throw response.error;
  if (!response.data) throw new Error('Couldn’t confirm the result. Please retry.');
  return response.data;
}
function App() {
  const [session,setSession] = useState<Session|null>(null), [authReady,setAuthReady] = useState(false);
  const [loginMode,setLoginMode] = useState<'sms'|'email'>('email'), [login,setLogin] = useState(''), [code,setCode] = useState(''), [codeSent,setCodeSent] = useState(false);
  const [authBusy,setAuthBusy] = useState(false), [authError,setAuthError] = useState('');
  const [allowed,setAllowed] = useState(false), [denied,setDenied] = useState(false), [page,setPage] = useState<PendingPage>({rows:[],total:0});
  const [search,setSearch] = useState(''), [limit,setLimit] = useState(25), [loading,setLoading] = useState(false);
  const [phone,setPhone] = useState(''), [busyPhone,setBusyPhone] = useState<string|null>(null), [error,setError] = useState(''), [notice,setNotice] = useState('');
  const identity = useRef<string|null>(null), generation = useRef(0), listRequest = useRef(0), lock = useRef(false), authLock = useRef(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true, eventSeen = false;
    const install = (s: Session|null) => {
      if (!active) return;
      const id = s?.user.id ?? null;
      if (identity.current !== id || !id) {
        identity.current = id; generation.current++; listRequest.current++;
        setPage({rows:[],total:0}); setAllowed(false); setDenied(false); setError(''); setNotice(''); setPhone(''); setSearch(''); setLimit(25);
        lock.current=false;setBusyPhone(null);
      }
      setSession(s);setAuthReady(true);
    };
    const {data} = supabase.auth.onAuthStateChange((_event,s) => {eventSeen=true;install(s)});
    supabase.auth.getSession().then(({data,error}) => { if (!eventSeen) install(error?null:data.session); }).catch(() => {if (!eventSeen) install(null)});
    return () => {active=false;data.subscription.unsubscribe()};
  }, []);
  const refresh = useCallback(async () => {
    if (!identity.current) return;
    const epoch=generation.current, request=++listRequest.current;
    setLoading(true);
    try {
      const result=await rpc<PendingPage>('pending',{search,limit});
      if (epoch!==generation.current || request!==listRequest.current) return;
      setPage(result);setAllowed(true);setDenied(false);setError('');
    } catch(e:any) {
      if (epoch!==generation.current || request!==listRequest.current) return;
      setPage({rows:[],total:0});
      if (e.code==='42501' || e.code==='PGRST301') {setAllowed(false);setDenied(true)}
      else setError('Couldn’t load requests. Tap Refresh to try again.');
    } finally {if(epoch===generation.current && request===listRequest.current)setLoading(false)}
  },[search,limit]);
  useEffect(() => {if(!session?.user.id)return; const timer=setTimeout(()=>void refresh(),200);return()=>clearTimeout(timer)},[session?.user.id,refresh]);
  useEffect(() => {const onFocus=()=>void refresh();window.addEventListener('focus',onFocus);return()=>window.removeEventListener('focus',onFocus)},[refresh]);
  async function signIn(event: FormEvent) {
    event.preventDefault();if(authLock.current || (codeSent && loginMode==='email'))return;authLock.current=true;setAuthBusy(true);setAuthError('');
    try {
      const destination=loginMode==='sms'?normalizePhone(login):login.trim();
      if(!destination)throw new Error('Enter your phone number, including the country code outside the US.');
      const result=codeSent ? await supabase.auth.verifyOtp(loginMode==='sms'?{phone:destination,token:code.trim(),type:'sms'}:{email:destination,token:code.trim(),type:'email'})
        : await supabase.auth.signInWithOtp(loginMode==='sms'?{phone:destination,options:{shouldCreateUser:false}}:{email:destination,options:{shouldCreateUser:false,emailRedirectTo:window.location.origin+'/approve'}});
      if(result.error)throw result.error;
      if(!codeSent)setCodeSent(true);else{setCode('');setCodeSent(false)}
    } catch(e:any) {setAuthError(e.message||'Couldn’t sign in. Try again.')} finally {authLock.current=false;setAuthBusy(false)}
  }
  async function approve(raw: string,name='') {
    if(lock.current || !allowed || !identity.current)return;
    const normalized=normalizePhone(raw);if(!normalized){setError('Enter a valid phone number.');return}
    lock.current=true;listRequest.current++;setLoading(false);setBusyPhone(normalized);setError('');setNotice('');
    const epoch=generation.current;
    try {
      const result=await rpc<Approval>('approve',{phone:normalized,name});
      if(epoch!==generation.current)return;
      if(result.phone!==normalized)throw new Error('Approval response did not match.');
      setNotice(approvalMessage(result));setPhone('');
      setPage(p=>({total:Math.max(0,p.total-(p.rows.some(r=>r.phone===normalized)?1:0)),rows:p.rows.filter(r=>r.phone!==normalized)}));
      void refresh();phoneInput.current?.blur();
    } catch(e:any) {
      if(epoch!==generation.current)return;
      if(e.code==='42501'){setAllowed(false);setDenied(true);setPage({rows:[],total:0})}
      setError(e.code==='22023'?e.message:'Approval wasn’t confirmed. Retry the same number; it won’t be added twice.');
    } finally {if(epoch===generation.current){lock.current=false;setBusyPhone(null)}}
  }
  async function signOut(){setAuthError('');const {error}=await supabase.auth.signOut({scope:'local'});if(error)setError('Couldn’t sign out. Please try again.');}
  return <main>
    <header><a className="brand" href="/approve" aria-label="Spotted approvals"><img src="/brand/spotted-app-icon-v1.png" alt=""/><span>Spotted</span></a>{session?<button className="quiet" onClick={()=>void signOut()} disabled={!!busyPhone}>Sign out</button>:null}</header>
    <p className="eyebrow">PRIVATE ACCESS</p><h1>Approve people.</h1><p className="intro">A little less waiting. A few more friends.</p>
    {!authReady?<p role="status">Opening approvals…</p>:!session?<section className="panel">
      <h2>{codeSent&&loginMode==='email'?'Check your email':'Sign in to approve'}</h2><p className="muted">{codeSent&&loginMode==='email'?'Tap the sign-in link we sent to continue.':'Use your Spotted admin account.'}</p>
      <form onSubmit={signIn}>
        <label htmlFor="login">{loginMode==='sms'?'Your phone number':'Your email'}</label>
        <input id="login" type={loginMode==='sms'?'tel':'email'} autoComplete={loginMode==='sms'?'tel':'email'} value={login} onChange={e=>setLogin(e.target.value)} disabled={codeSent||authBusy} placeholder={loginMode==='sms'?'(201) 555-0123':'you@example.com'} required/>
        {codeSent&&loginMode==='sms'?<><label htmlFor="code">Verification code</label><input id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} maxLength={8} autoFocus required/></>:null}
        {authError?<p role="alert" className="error">{authError}</p>:null}
        {!(codeSent&&loginMode==='email')?<button className="primary" disabled={authBusy||!login.trim()||(codeSent&&!code.trim())}>{authBusy?'One moment…':codeSent?'Sign in':loginMode==='email'?'Send sign-in link':'Send code'}</button>:null}
      </form>
      <button className="text-button" disabled={authBusy} onClick={()=>{if(codeSent){setCodeSent(false);setCode('')}else{setLoginMode(loginMode==='sms'?'email':'sms');setLogin('')}setAuthError('')}}>{codeSent?(loginMode==='sms'?'Use another number':'Use another email'):loginMode==='sms'?'Sign in with email':'Sign in with phone'}</button>
    </section>:denied?<section className="panel"><h2>Admin account required</h2><p className="muted">Sign in with the account you use to manage Spotted access.</p></section>:<>
      {error?<div role="alert" className="error message">{error}</div>:null}
      {notice?<div role="status" className="success message">{notice}</div>:null}
      {!allowed?<section className="panel"><p>{loading?'Checking admin access…':'Requests aren’t available yet.'}</p><button onClick={()=>void refresh()} disabled={loading}>Refresh</button></section>:<>
        <section className="panel"><h2>Add by number</h2><form onSubmit={e=>{e.preventDefault();void approve(phone)}}>
          <label htmlFor="phone">Phone number</label><input ref={phoneInput} id="phone" type="tel" autoComplete="off" placeholder="(201) 555-0123" value={phone} onChange={e=>{setPhone(e.target.value);setError('')}} maxLength={64} disabled={!!busyPhone}/>
          <button className="primary" disabled={!!busyPhone||!normalizePhone(phone)}>{busyPhone&&busyPhone===normalizePhone(phone)?'Approving…':'Approve access'}</button>
        </form></section>
        <section className="waiting"><div className="section-heading"><h2>Waiting <span className="count">{page.total}</span></h2><button className="quiet" onClick={()=>void refresh()} disabled={loading||!!busyPhone}>{loading?'Refreshing…':'Refresh'}</button></div>
          <label className="sr-only" htmlFor="search">Find a request by name or number</label><input id="search" type="search" placeholder="Search name or number" value={search} onChange={e=>{setSearch(e.target.value);setLimit(25)}}/>
          <div className="people" aria-busy={loading}>{page.rows.map(person=><div className="person" key={person.phone}><div className="person-info"><strong>{person.name||displayPhone(person.phone)}</strong>{person.name?<span>{displayPhone(person.phone)}</span>:null}<small>{person.source}</small></div><button className="approve" disabled={!!busyPhone||loading} onClick={()=>void approve(person.phone,person.name)} aria-label={`Approve ${person.name||displayPhone(person.phone)}`}>{busyPhone===person.phone?'Adding…':'Approve'}</button></div>)}</div>
          {!loading&&!error&&page.rows.length===0?<p className="empty">{search?'No matching requests.':'You’re all caught up.'}</p>:null}
          {page.total>page.rows.length&&limit<200?<button className="more" disabled={loading} onClick={()=>setLimit(n=>Math.min(200,n+25))}>Show more</button>:null}
          {page.total>200&&limit===200?<p className="muted">Search a name or number to find more requests.</p>:null}
        </section>
        <footer>Tip: add this page to your Home Screen for quick access.</footer>
      </>}
    </>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
