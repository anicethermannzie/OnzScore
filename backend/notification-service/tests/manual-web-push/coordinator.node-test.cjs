'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createCoordinator}=require('./coordinator');
function fakeClock() {
  let time=0,id=0;const tasks=new Map();
  return {now:()=>time,setTimer:(fn,ms)=>{tasks.set(++id,{fn,at:time+ms});return id;},
    clearTimer:id=>tasks.delete(id),count:()=>tasks.size,
    tick(ms){time+=ms;for(const [id,t] of [...tasks])if(t.at<=time){tasks.delete(id);t.fn();}}};
}
async function fixture(approvePair=async()=>true){
  const c=fakeClock();let options,listen,handler,starts=0;
  const server=new EventEmitter();
  server.listen=(value,cb)=>{listen=value;cb();};
  server.address=()=>({address:'127.0.0.1',port:45678});
  server.close=cb=>cb();
  const coordinator=createCoordinator({approvePair,...c,randomBytes:n=>Buffer.alloc(n,7),
    createServer:(value,fn)=>{starts++;options=value;handler=fn;return server;}});
  assert.equal(starts,0);
  await coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  return {coordinator,c,server,get options(){return options;},get listen(){return listen;},get handler(){return handler;}};
}
const proof='a'.repeat(64);
function request({method='POST',url='/pair/challenge',headers={},body,rawHeaders}={}){
  if(body===undefined)body=url==='/pair/challenge'?JSON.stringify({requestId:proof}):'{}';
  const req=new EventEmitter();Object.assign(req,{method,url,headers:{
    host:'127.0.0.1:45678',origin:'http://127.0.0.1:45678',
    'sec-fetch-site':'same-origin','content-type':'application/json',...headers}});
  if(rawHeaders)req.rawHeaders=rawHeaders;req.pause=()=>{};
  const res=new EventEmitter();res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};
  res.write=value=>{res.body=value;return true;};
  res.end=value=>{if(value!==undefined)res.body=value;res.writableEnded=true;res.writableFinished=true;res.emit('finish');};
  return {req,res,body};
}
async function dispatch(f,input={}){
  const {req,res,body}=request(input);const p=f.coordinator.handle(req,res);
  if(body!==null){req.emit('data',Buffer.from(body));req.emit('end');}
  await p;return res;
}
async function pairInput(f){
  const response=await dispatch(f);assert.equal(response.status,200);
  return {url:'/pair',body:JSON.stringify({label:JSON.parse(response.body).label,requestId:proof})};
}
async function paired(f){return dispatch(f,await pairInput(f));}

test('factory/import do not listen; explicit start binds numeric loopback port zero',async()=>{
  assert.throws(()=>createCoordinator(),/OWNER_APPROVAL_REQUIRED/);
  const f=await fixture();assert.deepEqual(f.listen,{host:'127.0.0.1',port:0,exclusive:true});
  assert.equal(f.options.maxHeaderSize,8192);await f.coordinator.stop();
});
for(const [label,headers] of [
  ['missing host',{host:undefined}],['wrong host',{host:'attacker.example'}],
  ['rebinding host',{host:'127.0.0.1.attacker.example:45678'}],
  ['missing origin',{origin:undefined}],['null origin',{origin:'null'}],
  ['wrong origin',{origin:'http://127.0.0.1:1'}],
  ['cross site',{'sec-fetch-site':'cross-site'}],
  ['wrong content type',{'content-type':'text/plain'}],
  ['compressed',{'content-encoding':'gzip'}],
  ['huge declared body',{'content-length':'4097'}],
  ['huge headers',{'x-padding':'x'.repeat(8192)}],
])test('rejects '+label,async()=>{const f=await fixture();const r=await dispatch(f,{headers});assert.equal(r.status,403);await f.coordinator.stop();});
for(const [label,input] of [
  ['wrong method',{method:'PUT'}],['malformed JSON',{body:'{"broken"'}],
  ['unknown fields',{body:'{"privateKey":"secret"}'}],
  ['array schema',{body:'[]'}],['oversized body',{body:' '.repeat(4097)}],
  ['traversal',{url:'/../coordinator.js'}],['private script',{method:'GET',url:'/coordinator-session.js'}],
])test('rejects '+label,async()=>{const f=await fixture();const r=await dispatch(f,input);assert.ok(r.status>=400);assert.ok(!r.body.includes('secret'));await f.coordinator.stop();});
test('duplicate raw headers rejected',async()=>{const f=await fixture();const r=await dispatch(f,{rawHeaders:['Host','127.0.0.1:45678','Host','evil']});assert.equal(r.status,403);await f.coordinator.stop();});
test('body deadline fails without a socket',async()=>{const f=await fixture();const {req,res}=request();const p=f.coordinator.handle(req,res);f.c.tick(5000);await p;assert.equal(res.status,403);await f.coordinator.stop();});
test('asset allowlist returns restrictive headers, no capabilities',async()=>{
  const f=await fixture();const r=await dispatch(f,{method:'GET',url:'/'});
  assert.equal(r.status,200);assert.match(r.headers['Content-Security-Policy'],/frame-ancestors 'none'/);
  assert.equal(r.headers['Cache-Control'],'no-store');assert.equal(r.headers['X-Content-Type-Options'],'nosniff');
  assert.equal(r.headers['Access-Control-Allow-Origin'],undefined);await f.coordinator.stop();
});
for(const url of ['/enrollment/arm','/enrollment/handoff','/send','/delivery','/vapid','/credentials'])
test('disabled route '+url,async()=>{const f=await fixture();const r=await dispatch(f,{url});assert.equal(r.status,403);assert.deepEqual(JSON.parse(r.body),{error:'OPERATION_DISABLED'});await f.coordinator.stop();});
test('pair only releases capability after explicit callback approval',async()=>{
  let approve;const f=await fixture(()=>new Promise(r=>{approve=r;}));
  const input=await pairInput(f);const {req,res,body}=request(input);const p=f.coordinator.handle(req,res);req.emit('data',Buffer.from(body));req.emit('end');
  await microtasks();assert.equal(res.body,undefined);
  approve(true);await p;const result=JSON.parse(res.body);assert.match(result.capability,/^[a-f0-9]{64}$/);
  const closed=await dispatch(f,{url:'/close',headers:{'x-onz-capability':result.capability}});
  assert.equal(closed.status,200);
  assert.equal((await dispatch(f)).status,503);
});
test('approval failure is sanitized and discloses no raw exception',async()=>{
  const f=await fixture(()=>{throw Error('PRIVATE_TOKEN');});const r=await paired(f);
  assert.equal(r.status,403);assert.equal(r.body,'{"error":"REQUEST_REJECTED"}');await f.coordinator.stop();
});
test('unapproved start cannot construct a server',async()=>{
  let called=false;const f=createCoordinator({approvePair:()=>false,createServer:()=>{called=true;}});
  await assert.rejects(f.start('wrong'),/START_REJECTED/);assert.equal(called,false);
});


function socket() {
  const value=new EventEmitter();value.destroyed=false;
  value.setTimeout=(ms,fn)=>{value.timeoutMs=ms;value.timeout=fn;};
  value.destroy=()=>{value.destroyed=true;value.emit('close');};
  return value;
}
function scenario({limits={},creationError=false,listenError=false,address='127.0.0.1',delay=false,stallClose=false,approvePair=async()=>true}={}) {
  const c=fakeClock(),server=new EventEmitter();let listenCallback,closeCalls=0;
  server.listen=(options,callback)=>{listenCallback=callback;if(listenError)throw Error('PRIVATE_START_DETAIL');if(!delay)callback();};
  server.address=()=>({address,port:45678});
  server.close=callback=>{closeCalls++;if(!stallClose)callback();};
  const coordinator=createCoordinator({approvePair,...c,limits,randomBytes:n=>Buffer.alloc(n,9),
    createServer:()=>{if(creationError)throw Error('PRIVATE_START_DETAIL');return server;}});
  return {c,server,coordinator,listen:()=>listenCallback(),closeCalls:()=>closeCalls};
}
async function microtasks(){for(let i=0;i<16;i++)await Promise.resolve();}
async function closeRequest(f,{stall=false}={}) {
  const result=await paired(f);const capability=JSON.parse(result.body).capability;
  const {req,res}=request({url:'/close',headers:{'x-onz-capability':capability}});
  const peer=socket();f.server.emit('connection',peer);req.socket=peer;
  if(stall)res.end=value=>{if(value!==undefined)res.body=value;res.writableEnded=true;};
  const p=f.coordinator.handle(req,res);req.emit('data',Buffer.from('{}'));req.emit('end');
  await microtasks();return {p,res,peer};
}
test('closing response finishes before its socket is destroyed',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const result=await paired(f);const capability=JSON.parse(result.body).capability;
  const {req,res}=request({url:'/close',headers:{'x-onz-capability':capability}});
  const peer=socket();f.server.emit('connection',peer);req.socket=peer;
  res.end=value=>{assert.equal(peer.destroyed,false);if(value!==undefined)res.body=value;res.writableEnded=true;
    res.writableFinished=true;res.emit('finish');};
  const p=f.coordinator.handle(req,res);req.emit('data',Buffer.from('{}'));req.emit('end');await p;
  assert.equal(res.status,200);assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);
});
test('stalled closing response is bounded; repeated shutdown shares a promise',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const {p,peer,res}=await closeRequest(f,{stall:true});
  assert.equal(res.status,200);assert.equal(peer.destroyed,false);
  const a=f.coordinator.stop(),b=f.coordinator.stop();assert.equal(a,b);
  assert.equal((await dispatch(f)).status,503);
  const late=socket();f.server.emit('connection',late);assert.equal(late.destroyed,true);
  f.c.tick(2000);await p;await a;assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);
});
test('disconnect during closing response releases shutdown',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const {p,res,peer}=await closeRequest(f,{stall:true});
  res.emit('close');await p;assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);
});
for(const [name,options] of [
  ['synchronous creation failure',{creationError:true}],['synchronous listen failure',{listenError:true}],
  ['unexpected bound address',{address:'0.0.0.0'}],
])test('sanitizes '+name,async()=>{
  const f=scenario(options);await assert.rejects(f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION'),{message:'START_REJECTED'});
  assert.equal(f.c.count(),0);assert.equal((await dispatch(f)).status,503);
});
test('startup timeout clears timers; late listener cannot become usable',async()=>{
  const f=scenario({delay:true});const p=f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const rejected=assert.rejects(p,{message:'START_REJECTED'});
  f.c.tick(5000);await rejected;assert.equal(f.c.count(),0);
  const closes=f.closeCalls();f.listen();assert.ok(f.closeCalls()>closes);
  assert.equal((await dispatch(f)).status,503);
});
test('startup asynchronous and repeated errors remain sanitized',async()=>{
  const f=scenario({delay:true});const p=f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const rejected=assert.rejects(p,{message:'START_REJECTED'});
  f.server.emit('error',Error('PRIVATE_START_DETAIL'));
  f.server.emit('error',Error('PRIVATE_REPEAT_DETAIL'));
  await rejected;f.server.emit('error',Error('PRIVATE_LATE_DETAIL'));
  f.listen();assert.equal(f.c.count(),0);assert.equal((await dispatch(f)).status,503);
});
test('client parser rejection and repeated socket errors leave admission and capacity available',async()=>{
  const f=scenario({limits:{connections:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const peer=socket();f.server.emit('connection',peer);
  const error=Object.assign(Error('PRIVATE_PARSER_DETAIL'),{code:'HPE_UNEXPECTED_CONTENT_LENGTH',rawPacket:Buffer.from('PRIVATE_REQUEST')});
  f.server.emit('clientError',error,peer);
  assert.equal(peer.destroyed,true);assert.equal(f.closeCalls(),0);
  peer.emit('error',error);f.server.emit('clientError',error,peer);peer.emit('error',Error('PRIVATE_LATE'));
  const next=socket();f.server.emit('connection',next);assert.equal(next.destroyed,false);
  const response=await dispatch(f,{method:'GET',url:'/'});
  assert.equal(response.status,200);assert.doesNotMatch(String(response.body),/PRIVATE_/);
  assert.equal(f.closeCalls(),0);
  // A fatal server error must still shut down after a contained client failure.
  f.server.emit('error',Error('PRIVATE_SERVER_DETAIL'));
  await f.coordinator.stop();assert.equal(next.destroyed,true);assert.equal(f.c.count(),0);
  assert.equal((await dispatch(f)).status,503);
});

test('socket errors forwarded to clientError by an earlier native listener remain fatal',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const peer=socket();
  // Native HTTP installs this forwarding listener before emitting connection.
  peer.on('error',error=>f.server.emit('clientError',error,peer));
  f.server.emit('connection',peer);
  peer.emit('error',Error('PRIVATE_TRANSPORT_DETAIL'));
  assert.ok(f.closeCalls()>0);assert.equal(peer.destroyed,true);
  assert.equal((await dispatch(f)).status,503);
  peer.emit('error',Error('PRIVATE_LATE'));
  await f.coordinator.stop();assert.equal(f.c.count(),0);
});

test('client parser rejection during approval cancels the waiter without stopping the listener',async()=>{
  let approve;const f=scenario({approvePair:()=>new Promise(resolve=>{approve=resolve;})});
  await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');const input=await pairInput(f);
  const x=request(input),peer=socket();f.server.emit('connection',peer);x.req.socket=peer;
  const pending=f.coordinator.handle(x.req,x.res);x.req.emit('data',Buffer.from(x.body));x.req.emit('end');
  await microtasks();assert.equal(typeof approve,'function');
  f.server.emit('clientError',Error('PRIVATE_PARSER_DETAIL'),peer);await pending;
  approve(true);await microtasks();assert.equal(x.res.body,undefined);assert.equal(f.closeCalls(),0);
  assert.equal((await dispatch(f,input)).status,403);
  assert.equal((await dispatch(f,{method:'GET',url:'/'})).status,200);
  await f.coordinator.stop();assert.equal(f.c.count(),0);
});

test('runtime repeated errors shut down and reject all late admission',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  f.server.emit('error',Error('PRIVATE_RUNTIME_DETAIL'));f.server.emit('error',Error('PRIVATE_REPEAT_DETAIL'));
  await f.coordinator.stop();assert.equal(f.c.count(),0);
  const peer=socket();f.server.emit('connection',peer);assert.equal(peer.destroyed,true);
});
test('connection limit rejects excess and releases completed connection',async()=>{
  const f=scenario({limits:{connections:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const first=socket(),second=socket(),third=socket();
  f.server.emit('connection',first);f.server.emit('connection',second);
  assert.equal(first.destroyed,false);assert.equal(second.destroyed,true);
  first.destroy();f.server.emit('connection',third);assert.equal(third.destroyed,false);
  assert.equal(third.timeoutMs,5000);third.timeout();assert.equal(third.destroyed,true);
  await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('simultaneous slow bodies are bounded; completion releases reader capacity',async()=>{
  const f=scenario({limits:{readers:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const slow=request();const pending=f.coordinator.handle(slow.req,slow.res);
  const excess=await dispatch(f);assert.equal(excess.status,403);
  slow.req.emit('data',Buffer.from('broken'));slow.req.emit('end');await pending;
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
for(const mode of ['abort','timeout'])
test('body '+mode+' releases capacity',async()=>{
  const f=scenario({limits:{readers:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const slow=request();const pending=f.coordinator.handle(slow.req,slow.res);
  if(mode==='abort')slow.req.emit('aborted');else f.c.tick(5000);
  await pending;assert.equal(slow.res.status,403);
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('aggregate request limit rejects work before another reader allocation',async()=>{
  const f=scenario({limits:{requests:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const slow=request();const pending=f.coordinator.handle(slow.req,slow.res);
  assert.equal((await dispatch(f)).status,503);
  slow.req.emit('aborted');await pending;
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();
});
test('shutdown cancels readers immediately; no capacity or timers retained',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const slow=request();const p=f.coordinator.handle(slow.req,slow.res);
  await f.coordinator.stop();await p;
  assert.equal((await dispatch(f)).status,503);assert.equal(f.c.count(),0);
});
test('request deadline cancels approval and prevents a late capability',async()=>{
  const f=scenario({approvePair:()=>new Promise(()=>{})});
  await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const input=await pairInput(f);const {req,res,body}=request(input);const peer=socket();req.socket=peer;
  const p=f.coordinator.handle(req,res);req.emit('data',Buffer.from(body));req.emit('end');
  await microtasks();f.c.tick(35000);await p;
  assert.equal(res.status,503);assert.equal(peer.destroyed,true);
  assert.ok(!res.body.includes('capability'));await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('internal resource limits only narrow documented positive bounds',()=>{
  for(const limits of [{connections:9},{readers:0},{requests:1.5},{unknown:1},null,[]])
    assert.throws(()=>createCoordinator({approvePair:()=>false,limits}),/INVALID_LIMITS/);
});
test('shutdown grace destroys remaining sockets if server close callback stalls',async()=>{
  const f=scenario({stallClose:true});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const peer=socket();f.server.emit('connection',peer);
  const p=f.coordinator.stop();assert.equal(peer.destroyed,false);
  f.c.tick(2000);await p;assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);
});


test('stage A discloses only a label; missing/wrong proof and concurrent wait fail closed',async()=>{
  let approve,calls=0;const f=await fixture(()=>{calls++;return new Promise(r=>{approve=r;});});
  const input=await pairInput(f);assert.equal(calls,0);
  assert.equal((await dispatch(f)).status,403);
  const wrong={url:'/pair',body:JSON.stringify({...JSON.parse(input.body),requestId:'b'.repeat(64)})};
  assert.equal((await dispatch(f,wrong)).status,403);assert.equal(calls,0);
  const {req,res,body}=request(input),p=f.coordinator.handle(req,res);
  req.emit('data',Buffer.from(body));req.emit('end');await microtasks();assert.equal(res.body,undefined);
  assert.equal((await dispatch(f,input)).status,403);assert.equal(calls,1);
  approve(true);await p;assert.equal(res.status,200);await f.coordinator.stop();
});
test('challenge HTTP schema accepts no extra fields; private assets stay inaccessible',async()=>{
  const f=await fixture();
  for(const body of ['{}','{"requestId":"bad"}',JSON.stringify({requestId:proof,extra:true})])
    assert.equal((await dispatch(f,{body})).status,403);
  const r=await dispatch(f,{method:'GET',url:'/pairing.js'});assert.equal(r.status,200);
  assert.match(r.headers['Content-Security-Policy'],/script-src 'self'/);assert.doesNotMatch(r.body.toString('utf8'),/PRIVATE_TOKEN/);
  for(const url of ['/terminal-approval.js','/coordinator.js','/coordinator-session.js','/README.md','/coordinator.node-test.cjs'])
    assert.ok((await dispatch(f,{url,method:'GET'})).status>=400);
  await f.coordinator.stop();
});
test('aborted approval response closes session and prevents late capability issue',async()=>{
  let approve;const f=await fixture(()=>new Promise(r=>{approve=r;}));const input=await pairInput(f);
  const {req,res,body}=request(input),p=f.coordinator.handle(req,res);
  req.emit('data',Buffer.from(body));req.emit('end');await microtasks();res.destroyed=true;res.emit('close');
  await p;approve(true);await microtasks();assert.equal(res.body,undefined);
  assert.equal((await dispatch(f,input)).status,403);await f.coordinator.stop();assert.equal(f.c.count(),0);
});

// Phase 6N: strict body schemas and contained I/O faults; all streams are fakes.
for (const [name,body] of [
  ['empty-string member','{"":true}'],['unexpected member','{"unexpected":true}'],
  ['array','[]'],['null','null'],['string','"value"'],['number','1'],['boolean','true'],
  ['malformed','{"broken"'],['prototype member','{"__proto__":{}}'],
  ['duplicate empty member','{"":true,"":false}'],['oversized',' '.repeat(4097)],
]) test('close rejects '+name+' without consuming legitimate capability',async()=>{
  const f=await fixture(), result=JSON.parse((await paired(f)).body);
  const headers={'x-onz-capability':result.capability};
  const denied=await dispatch(f,{url:'/close',headers,body});
  assert.equal(denied.status,403);assert.equal(denied.body,'{"error":"REQUEST_REJECTED"}');
  const valid=await dispatch(f,{url:'/close',headers,body:'{}'});
  assert.equal(valid.status,200);assert.deepEqual(JSON.parse(valid.body),{closed:true});
  assert.equal(f.c.count(),0);
});
test('plain empty JSON with JSON whitespace is accepted only when authorized',async()=>{
  const f=await fixture();const result=JSON.parse((await paired(f)).body);
  assert.equal((await dispatch(f,{url:'/close',body:'{}'})).status,403);
  const closed=await dispatch(f,{url:'/close',headers:{'x-onz-capability':result.capability},body:' \r\n{ \t }\n'});
  assert.equal(closed.status,200);assert.equal(f.c.count(),0);
});
for(const [name,body] of [
  ['literal duplicate','{"requestId":"'+proof+'","requestId":"'+proof+'"}'],
  ['escaped duplicate','{"requestId":"'+proof+'","request\\u0049d":"'+proof+'"}'],
  ['discarded nested member','{"requestId":{"unexpected":true},"requestId":"'+proof+'"}'],
  ['discarded number','{"requestId":1,"requestId":"'+proof+'"}'],
]) test('challenge rejects '+name+' before reserving a challenge',async()=>{
  const f=await fixture();assert.equal((await dispatch(f,{body})).status,403);
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('unique escaped JSON names and hex characters retain their decoded meaning',async()=>{
  const f=await fixture();const body='{"request\\u0049d":"'+'\\u0061'.repeat(64)+'"}';
  const created=await dispatch(f,{body});assert.equal(created.status,200);
  const label=JSON.parse(created.body).label;
  const result=await dispatch(f,{url:'/pair',body:JSON.stringify({requestId:proof,label})});
  assert.equal(result.status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
for(const escaped of [false,true])test('pair rejects '+(escaped?'escaped':'literal')+' duplicate label without consuming challenge',async()=>{
  let approvals=0;const f=await fixture(()=>{approvals++;return true;}),input=await pairInput(f);
  const data=JSON.parse(input.body), key=escaped?'la\\u0062el':'label';
  const body='{"label":"'+data.label+'","'+key+'":"'+data.label+'","requestId":"'+proof+'"}';
  assert.equal((await dispatch(f,{url:'/pair',body})).status,403);assert.equal(approvals,0);
  assert.equal((await dispatch(f,input)).status,200);assert.equal(approvals,1);await f.coordinator.stop();
});
function faultyResponse(mode, input={method:'GET',url:'/'}) {
  const value=request(input),counts={head:0,write:0,end:0,destroy:0};const {res}=value;
  res.destroyed=false;
  res.destroy=()=>{if(res.destroyed)return;counts.destroy++;res.destroyed=true;res.emit('close');};
  res.writeHead=(status,headers)=>{
    counts.head++;if(mode==='head-throw')throw Error('PRIVATE_CAPABILITY');
    res.status=status;res.headers=headers;res.headersSent=true;
  };
  res.write=body=>{
    counts.write++;
    if(mode==='write-throw')throw Error('PRIVATE_CAPABILITY');
    if(mode==='write-error'){res.emit('error',Error('PRIVATE_CAPABILITY'));return false;}
    if(mode==='write-disconnect'){res.emit('close');return false;}
    res.body=body;return true;
  };
  res.end=()=>{
    counts.end++;if(mode==='end-throw')throw Error('PRIVATE_CAPABILITY');
    if(mode==='end-error'){res.emit('error',Error('PRIVATE_CAPABILITY'));return;}
    if(mode==='end-disconnect'){res.emit('close');return;}
    res.writableEnded=true;res.writableFinished=true;res.emit('finish');
  };
  return {...value,counts};
}
for(const mode of ['head-throw','write-throw','end-throw','write-error','end-error','write-disconnect','end-disconnect'])
test('response '+mode+' is contained with one response attempt and bounded idempotent shutdown',async()=>{
  const f=await fixture(),x=faultyResponse(mode);await f.coordinator.handle(x.req,x.res);
  const a=f.coordinator.stop(),b=f.coordinator.stop();assert.equal(a,b);await a;
  assert.equal(x.counts.head,1);assert.ok(x.counts.write<=1);assert.ok(x.counts.end<=1);assert.equal(x.counts.destroy,1);
  assert.ok(!String(x.res.body).includes('PRIVATE_CAPABILITY'));
  const before=JSON.stringify(x.counts);
  x.res.emit('error',Error('PRIVATE_REPEAT'));x.res.emit('error',Error('PRIVATE_LATE'));
  x.res.emit('close');x.res.emit('finish');await microtasks();
  assert.equal(JSON.stringify(x.counts),before);assert.equal(f.c.count(),0);
  assert.equal((await dispatch(f)).status,503);
});
test('response error during body read releases body and handler resources exactly once',async()=>{
  const f=scenario({limits:{requests:1,readers:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const x=faultyResponse('none',{body:null});const pending=f.coordinator.handle(x.req,x.res);
  assert.equal(x.req.listenerCount('data'),1);
  x.res.emit('error',Error('PRIVATE_TOKEN'));await pending;await f.coordinator.stop();
  assert.equal(x.req.listenerCount('data'),0);assert.equal(x.req.listenerCount('end'),0);assert.equal(x.req.listenerCount('aborted'),0);
  assert.equal(x.counts.head,0);assert.equal(x.counts.write,0);assert.equal(x.counts.end,0);
  x.req.emit('error',Error('PRIVATE_LATE'));x.res.emit('error',Error('PRIVATE_LATE'));assert.equal(f.c.count(),0);
});
test('socket errors during approval cancel the waiter and cannot issue a late capability',async()=>{
  let approve;const f=scenario({approvePair:()=>new Promise(r=>{approve=r;})});
  await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');const input=await pairInput(f);
  const x=faultyResponse('none',input),peer=socket();f.server.emit('connection',peer);x.req.socket=peer;
  const pending=f.coordinator.handle(x.req,x.res);x.req.emit('data',Buffer.from(x.body));x.req.emit('end');
  await microtasks();assert.equal(typeof approve,'function');assert.equal(x.counts.head,0);
  peer.emit('error',Error('PRIVATE_CAPABILITY'));await pending;approve(true);await microtasks();
  assert.equal(x.counts.head,0);assert.equal(x.counts.write,0);assert.equal(x.res.body,undefined);assert.equal(peer.destroyed,true);
  peer.emit('error',Error('PRIVATE_LATE'));peer.emit('error',Error('PRIVATE_REPEAT'));
  await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('socket disconnect while reading releases handler and body-reader capacity',async()=>{
  const f=scenario({limits:{requests:1,readers:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const x=request({body:null}),peer=socket();f.server.emit('connection',peer);x.req.socket=peer;
  const pending=f.coordinator.handle(x.req,x.res);peer.destroy();await pending;
  assert.equal(x.req.listenerCount('data'),0);assert.equal(x.res.body,undefined);
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('repeated finish notifications cannot underflow handler or reader limits',async()=>{
  const f=scenario({limits:{requests:1,readers:1}});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const x=request({body:'null'});const first=f.coordinator.handle(x.req,x.res);x.req.emit('data',Buffer.from(x.body));x.req.emit('end');
  await first;x.res.emit('finish');x.res.emit('finish');
  const slow=request({body:null}),pending=f.coordinator.handle(slow.req,slow.res);
  assert.equal((await dispatch(f)).status,503);slow.req.emit('aborted');await pending;
  assert.equal((await dispatch(f)).status,200);await f.coordinator.stop();assert.equal(f.c.count(),0);
});
test('closing response failure racing with shutdown stays bounded and releases the same promise',async()=>{
  const f=scenario();await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const {p,res,peer}=await closeRequest(f,{stall:true});const a=f.coordinator.stop();
  res.emit('error',Error('PRIVATE_CAPABILITY'));res.emit('close');res.emit('finish');
  await p;await a;assert.equal(a,f.coordinator.stop());assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);
  res.emit('error',Error('PRIVATE_LATE'));assert.equal(f.c.count(),0);
});
test('failed closing response with stalled server still releases handlers within shutdown grace',async()=>{
  const f=scenario({stallClose:true});await f.coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION');
  const {p,res,peer}=await closeRequest(f,{stall:true});res.emit('error',Error('PRIVATE_CAPABILITY'));
  const stopped=f.coordinator.stop();f.c.tick(2000);await stopped;await p;
  assert.equal(peer.destroyed,true);assert.equal(f.c.count(),0);assert.equal(stopped,f.coordinator.stop());
});
test('response length matches serialized payload; normal close still flushes before socket destruction',async()=>{
  const f=await fixture();const r=await dispatch(f,{method:'GET',url:'/'});
  assert.equal(r.status,200);assert.equal(r.headers['Content-Length'],Buffer.byteLength(r.body));
  assert.equal(r.headers.Connection,'close');await f.coordinator.stop();
});
