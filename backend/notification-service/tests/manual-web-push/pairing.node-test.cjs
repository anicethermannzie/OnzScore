'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'pairing.js'),'utf8');
const origin='http://127.0.0.1:45678',label='0123456789abcdef',capability='c'.repeat(64);
const response=(route,value,extra={})=>({ok:true,url:origin+route,redirected:false,json:async()=>value,...extra});
function fixture({reply,href=origin+'/',framed=false,secure=true}={}){
  const elements={},pageEvents={},calls=[],timers=new Map();let id=0,randomCalls=0;
  for(const key of ['origin','challenge','status','pair','close'])elements[key]={textContent:'',disabled:key==='close',
    events:{},addEventListener(name,fn){this.events[name]=fn;}};
  const window={location:{origin,href},isSecureContext:secure,addEventListener:(name,fn)=>{pageEvents[name]=fn;}};
  window.self=window;window.top=framed?{}:window;
  const context={window,document:{getElementById:id=>elements[id]},URL,AbortController,Uint8Array,
    crypto:{getRandomValues(array){randomCalls++;return array.fill(42);}},
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
    console:{log(){throw Error('LOG_FORBIDDEN');},error(){throw Error('LOG_FORBIDDEN');}},
    fetch:async(url,options)=>{const route=url.slice(origin.length);calls.push({url,route,options});
      if(reply)return reply(route,options);
      if(route==='/pair/challenge')return response(route,{label});
      if(route==='/pair')return response(route,{capability,operation:'close'});
      if(route==='/close')return response(route,{closed:true});throw Error('NETWORK_FORBIDDEN');}};
  vm.runInNewContext(source,context,{timeout:1000});
  return {context,elements,pageEvents,calls,timers,randomCalls:()=>randomCalls,
    click:(key='pair',trusted=true)=>elements[key].events.click?.({isTrusted:trusted}),
    expire(){for(const [key,t]of [...timers]){timers.delete(key);t.fn();}}};
}
async function turns(){for(let i=0;i<12;i++)await Promise.resolve();}
test('initialization has no network, permission, credential or subscription side effects',()=>{
  const f=fixture();assert.equal(f.calls.length,0);assert.equal(f.randomCalls(),0);assert.equal(f.timers.size,0);
  assert.equal(f.elements.origin.textContent,origin);assert.equal(f.elements.close.disabled,true);
  assert.doesNotMatch(source,/Notification|serviceWorker|pushManager|\.subscribe\(|localStorage|sessionStorage|console\.|innerHTML|eval\(/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'enrollment.html'),'utf8'),/unsafe-inline|onclick=|<script>/);
});
test('explicit trusted action creates challenge then waits; capability stays closure-only',async()=>{
  let approve;const f=fixture({reply:route=>route==='/pair/challenge'?response(route,{label}):new Promise(r=>{approve=r;})});
  await f.click('pair',false);assert.equal(f.calls.length,0);
  const p=f.click();await turns();assert.equal(f.calls.length,2);assert.equal(f.elements.challenge.textContent,label);
  assert.match(f.elements.status.textContent,/Waiting/);assert.equal(f.elements.close.disabled,true);
  const a=JSON.parse(f.calls[0].options.body),b=JSON.parse(f.calls[1].options.body);
  assert.match(a.requestId,/^[a-f0-9]{64}$/);assert.equal(b.requestId,a.requestId);assert.equal(b.label,label);
  assert.equal(await f.click(),undefined);assert.equal(f.calls.length,2);
  approve(response('/pair',{capability,operation:'close'}));await p;assert.equal(f.elements.close.disabled,false);
  assert.equal(f.context.capability,undefined);assert.equal(f.context.window.capability,undefined);
  assert.equal(f.context.window.takeDisposableEnrollment,undefined);
  assert.ok(Object.values(f.elements).every(el=>!el.textContent.includes(capability)));assert.equal(f.timers.size,0);
});
test('same-origin bounded requests prohibit redirects, credentials and secret URLs; close is one-use',async()=>{
  const f=fixture();await f.click();await f.click('close');await f.click('close');
  assert.deepEqual(f.calls.map(c=>c.route),['/pair/challenge','/pair','/close']);
  for(const c of f.calls){assert.equal(c.options.method,'POST');assert.equal(c.options.mode,'same-origin');
    assert.equal(c.options.credentials,'omit');assert.equal(c.options.redirect,'error');assert.equal(c.options.cache,'no-store');
    assert.equal(c.options.referrerPolicy,'no-referrer');assert.equal(c.options.headers['Content-Type'],'application/json');
    assert.ok(!c.url.includes(capability));}
  assert.equal(f.calls[2].options.headers['X-Onz-Capability'],capability);assert.equal(f.calls[2].options.body,'{}');
  assert.match(f.elements.status.textContent,/closed/);assert.equal(f.timers.size,0);
});
test('framing, insecure context and nonliteral page URLs fail closed before network',async()=>{
  for(const options of [{framed:true},{secure:false},{href:origin+'/?token=bad'},{href:'https://external.invalid/'}]){
    const f=fixture(options);await f.click();assert.equal(f.calls.length,0);assert.equal(f.elements.pair.disabled,true);
    assert.equal(f.elements.status.textContent,'Pairing unavailable.');}
});
for(const mode of ['denied','error','redirect','wrong-response-origin','bad-label','bad-capability','extra-field'])
test('sanitizes '+mode+' and never offers a retry',async()=>{
  const f=fixture({reply:route=>{
    if(mode==='error')throw Error('PRIVATE_ENDPOINT_TOKEN');
    if(mode==='denied')return response(route,{}, {ok:false});
    if(mode==='redirect')return response(route,{label},{redirected:true});
    if(mode==='wrong-response-origin')return response(route,{label},{url:'https://external.invalid/'});
    if(route==='/pair/challenge')return response(route,mode==='bad-label'?{label:'PRIVATE_ENDPOINT_TOKEN'}:{label});
    return response(route,mode==='extra-field'?{capability,operation:'close',secret:'PRIVATE_ENDPOINT_TOKEN'}:{capability:'PRIVATE_ENDPOINT_TOKEN',operation:'close'});
  }});
  await f.click();assert.match(f.elements.status.textContent,/denied/);assert.equal(f.elements.close.disabled,true);
  assert.ok(Object.values(f.elements).every(el=>!el.textContent.includes('PRIVATE_')));const count=f.calls.length;
  await f.click();assert.equal(f.calls.length,count);assert.equal(f.timers.size,0);
});
test('timeout aborts waiting request; late response cannot restore authorization',async()=>{
  let approve;const f=fixture({reply:route=>route==='/pair/challenge'?response(route,{label}):new Promise(r=>{approve=r;})});
  const p=f.click();await turns();f.expire();assert.equal(f.calls[1].options.signal.aborted,true);
  approve(response('/pair',{capability,operation:'close'}));await p;assert.match(f.elements.status.textContent,/timed out/);
  assert.equal(f.elements.close.disabled,true);await f.click('close');assert.equal(f.calls.length,2);
});
test('page departure discards capability without enrollment, delivery or automatic cleanup',async()=>{
  const f=fixture();await f.click();f.pageEvents.pagehide();await f.click('close');
  assert.equal(f.calls.length,2);assert.equal(f.elements.close.disabled,true);assert.equal(f.timers.size,0);
});
test('closing errors remain sanitized and cannot retry the consumed capability',async()=>{
  const f=fixture({reply:route=>route==='/pair/challenge'?response(route,{label}):route==='/pair'?
    response(route,{capability,operation:'close'}):Promise.reject(Error('PRIVATE_ENDPOINT_TOKEN'))});
  await f.click();await f.click('close');await f.click('close');assert.equal(f.calls.length,3);
  assert.equal(f.elements.status.textContent,'Local closure failed. No retry.');assert.equal(f.timers.size,0);
});
