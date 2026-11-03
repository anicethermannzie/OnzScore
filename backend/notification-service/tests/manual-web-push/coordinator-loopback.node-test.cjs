'use strict';
const test=require('node:test');
const http=require('node:http');
const net=require('node:net');
const {once,EventEmitter}=require('node:events');
const {createTerminalApproval}=require('./terminal-approval');
const {performance}=require('node:perf_hooks');
const {createCoordinator}=require('./coordinator');

const clients=new Set(), coordinators=new Set(), servers=new Set(), accepted=new Set();
const terminals=new Set();
let total=0,peak=0,passed=0,failed=0;
const startedAt=performance.now();
// Per-group connection budgets: 9 + 16 + 6 + 2 + 3 + 3 + 2 + 2 = 43.
const PLANNED_CONNECTIONS=43;
const check=value=>{if(!value)throw new Error('CHECK_FAILED');};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function deadline(promise,ms=8000) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('LOCAL_DEADLINE')),ms);})])
    .finally(()=>clearTimeout(timer));
}
function client(port) {
  check(Number.isInteger(port)&&port>0&&port<=65535);
  check(total<60&&clients.size<10);
  total++;
  const socket=net.createConnection({host:'127.0.0.1',port,family:4,
    lookup:(_host,_options,callback)=>callback(new Error('DNS_FORBIDDEN'))});
  clients.add(socket);peak=Math.max(peak,clients.size);
  socket.on('error',()=>{});socket.once('close',()=>clients.delete(socket));
  return socket;
}
async function destroyClient(socket) {
  if(socket.closed)return;
  const closed=once(socket,'close').catch(()=>{});
  socket.destroy();await deadline(closed);
}
async function fixture(approvePair=async()=>false,limits={},fault) {
  let server;
  const events=new (require('node:events').EventEmitter)();
  const coordinator=createCoordinator({approvePair,limits,
    createServer:(options,handler)=>{
      server=http.createServer(options,(req,res)=>{
        // Observe only lifecycle events; do not change coordinator behavior.
        res.once('finish',()=>events.emit('response-finished',req.url));
        const pending=handler(req,res);
        if(fault && req.url==='/pair/challenge') {
          const target=fault==='response'?res:req.socket;
          check(target.listenerCount('error')>0);
          target.emit('error',new Error('SYNTHETIC_IO_FAILURE'));
        }
        events.emit('handled',req.url);
        return pending;
      });
      servers.add(server);
      server.on('connection',socket=>{
        accepted.add(socket); // No test-side server error sink: coordinator owns error handling.
        socket.once('close',()=>accepted.delete(socket));
      });
      return server;
    }});
  coordinators.add(coordinator);
  const {origin}=await deadline(coordinator.start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION'));
  check(server.address().address==='127.0.0.1');
  check(server.address().port>0);
  const port=server.address().port;
  return {coordinator,server,events,origin,port,host:'127.0.0.1:'+port};
}
async function stop(f) {
  const started=performance.now();
  await deadline(f.coordinator.stop(),3500);
  await turn();
  check(performance.now()-started<3500);
  check(!f.server.listening);
  coordinators.delete(f.coordinator);
}
const proof='a'.repeat(64); // Synthetic continuity nonce, never logged.
function request(f,{url='/pair/challenge',method='POST',headers={},body,inactivity=7000,waitMs=8000}={}) {
  if(body===undefined)body=url==='/pair/challenge'?JSON.stringify({requestId:proof}):'{}';
  let req,socket,closed;
  const agent=new http.Agent({keepAlive:false});
  agent.createConnection=()=>{
    socket=client(f.port);
    closed=new Promise(resolve=>socket.once('close',resolve));
    return socket;
  };
  const result=new Promise(resolve=>{
    const configured={Host:f.host,Origin:f.origin,'Sec-Fetch-Site':'same-origin',
      'Content-Type':'application/json',Connection:'close',...headers};
    for(const name of Object.keys(configured))if(configured[name]===undefined)delete configured[name];
    req=http.request({hostname:'127.0.0.1',port:f.port,family:4,path:url,method,
      setHost:false,agent,headers:configured},res=>{
      const chunks=[];let bytes=0;
      res.on('data',chunk=>{bytes+=chunk.length;if(bytes>32768)res.destroy();else chunks.push(chunk);});
      res.on('error',()=>resolve({rejected:true}));
      res.on('aborted',()=>resolve({rejected:true}));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,
        body:Buffer.concat(chunks).toString('utf8'),complete:res.complete}));
    });
    req.on('error',()=>resolve({rejected:true}));
    req.setTimeout(inactivity,()=>req.destroy());
    req.end(body);
  });
  return deadline(result,waitMs).then(async value=>{
    if(closed)await deadline(closed);
    return value;
  }).finally(()=>{req?.destroy();agent.destroy();});
}
const rejected=res=>res.rejected===true||(Number.isInteger(res.status)&&res.status>=400);
async function raw(f,text,{wait=true}={}) {
  const socket=client(f.port);
  await deadline(once(socket,'connect'));
  let buffer='';
  const closed=new Promise(resolve=>{
    socket.on('data',chunk=>{buffer+=chunk.toString('utf8');if(buffer.length>32768)socket.destroy();});
    socket.once('close',()=>resolve(buffer));
  });
  socket.write(text);
  if(!wait)return {socket,closed};
  try{return await deadline(closed);}finally{await destroyClient(socket);}
}
async function pairInput(f) {
  const result=await request(f);check(result.status===200&&result.complete);
  const value=JSON.parse(result.body);check(/^[a-f0-9]{16}$/.test(value.label));
  return {url:'/pair',body:JSON.stringify({label:value.label,requestId:proof})};
}
async function paired(f) { return request(f,await pairInput(f)); }
function partial(f) {
  return raw(f,'POST /pair HTTP/1.1\r\nHost: '+f.host+'\r\nOrigin: '+f.origin+
    '\r\nSec-Fetch-Site: same-origin\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{',{wait:false});
}
async function cleanup() {
  // Transfer error ownership before cancelling even a still-pending prompt.
  let terminalCleanupFailed=false;
  for(const tty of terminals){try{tty.dispose();}catch{terminalCleanupFailed=true;}}
  for(const socket of clients)socket.destroy();
  await Promise.allSettled([...coordinators].map(c=>c.stop()));
  for(const socket of accepted)socket.destroy();
  await until(()=>clients.size===0&&accepted.size===0);
  for(const tty of terminals){try{tty.clean();}catch{terminalCleanupFailed=true;}}
  check(!terminalCleanupFailed);
}
const watchdog=setTimeout(()=>{
  void cleanup().finally(()=>{process.stderr.write('LOOPBACK_RUNTIME_LIMIT\n');process.exit(1);});
},85000);


function terminal() {
  const input=new EventEmitter(),output=new EventEmitter(),interrupts=new EventEmitter();
  input.isTTY=true;output.isTTY=true;input.readableFlowing=false;
  input.pause=()=>{input.readableFlowing=false;};input.resume=()=>{input.readableFlowing=true;};
  let prompt='',ready;
  const entered=new Promise(resolve=>{ready=resolve;});
  output.write=text=>{prompt+=text;ready();return true;};
  const timers=new Set();
  const approve=createTerminalApproval({input,output,interrupts,
    setTimer(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);return timer;},
    clearTimer(timer){clearTimeout(timer);timers.delete(timer);}});
  let disposed=false,inputErrors=0,outputErrors=0;
  const onInputError=()=>{inputErrors++;},onOutputError=()=>{outputErrors++;};
  const tty={input,output,interrupts,approve,entered,
    dispose(){
      if(disposed)return;
      // These fake terminals remain owned by the harness after adapter disposal.
      // Keep successor handlers attached for arbitrarily delayed error events.
      input.on('error',onInputError);output.on('error',onOutputError);
      approve.dispose();approve.dispose();disposed=true;
      check(input.listeners('error').length===1&&input.listeners('error')[0]===onInputError);
      check(output.listeners('error').length===1&&output.listeners('error')[0]===onOutputError);
      const beforeInput=inputErrors,beforeOutput=outputErrors;
      input.emit('error',new Error('SYNTHETIC_TERMINAL_FAILURE'));
      output.emit('error',new Error('SYNTHETIC_TERMINAL_FAILURE'));
      check(inputErrors===beforeInput+1&&outputErrors===beforeOutput+1);
    },
    yes(){const match=prompt.match(/Challenge: ([a-f0-9]{16})/);check(match);const origin=prompt.match(/Pairing origin: (http:\/\/127\.0\.0\.1:\d+)/);check(origin);input.emit('data','APPROVE '+match[1]+' '+origin[1]+'\n');},
    clean(){
      // Settlement must release request resources independently of disposal.
      check(timers.size===0&&input.readableFlowing===false);
      for(const event of ['data','end','close'])check(input.listenerCount(event)===0);
      for(const event of ['SIGINT','SIGTERM'])check(interrupts.listenerCount(event)===0);
      tty.dispose();
      check(input.listeners('error').length===1&&input.listeners('error')[0]===onInputError);
      check(output.listeners('error').length===1&&output.listeners('error')[0]===onOutputError);
    },
    noLeak(value){check(!prompt.includes(value));}};
  terminals.add(tty);return tty;
}
async function until(predicate,ms=3000) {
  const limit=performance.now()+ms;
  while(!predicate()){check(performance.now()<limit);await new Promise(resolve=>setTimeout(resolve,10));}
}
async function begin(f,tty) {
  const input=await pairInput(f);let settled=false;
  const pending=request(f,input).then(value=>{settled=true;return value;});
  await deadline(tty.entered);check(!settled);
  return {input,pending};
}
test('controlled numeric-loopback coordinator integration',{timeout:88000},async t=>{
  check(PLANNED_CONNECTIONS<60);
  async function run(name,fn) {
    let broke=false;
    await t.test(name,async()=>{try{await fn();passed++;}catch{failed++;broke=true;throw new Error('LOOPBACK_CHECK_FAILED: '+name);}});
    if(broke)throw new Error('STOP_AFTER_FIRST_FAILURE');
    check(total<=PLANNED_CONNECTIONS);
  }
  try {
    await run('public assets, exact boundaries and disabled routes',async()=>{
      const f=await fixture();
      for(const url of ['/','/pairing.js','/service-worker.js']){
        const r=await request(f,{url,method:'GET',body:''});
        check(r.status===200&&r.complete&&r.headers['cache-control']==='no-store');
        check(r.headers['content-security-policy'].includes("frame-ancestors 'none'"));
        check(r.headers['x-content-type-options']==='nosniff'&&!r.headers['access-control-allow-origin']);
      }
      for(const entry of [{url:'/coordinator.js',method:'GET'}, {headers:{Host:'wrong.invalid'}},
        {headers:{Origin:'http://127.0.0.1:1'}},{headers:{'Content-Type':'text/plain'}},
        {url:'/enrollment/handoff'},{url:'/delivery'}])check(rejected(await request(f,entry)));
      await stop(f);
    });
    await run('real terminal approval, continuity, concurrent rejection and strict closure JSON',async()=>{
      const tty=terminal(),f=await fixture(tty.approve);
      const input=await pairInput(f);
      check(rejected(await request(f))); // Only one challenge.
      const original=JSON.parse(input.body);
      check(rejected(await request(f,{...input,body:JSON.stringify({...original,requestId:'b'.repeat(64)})})));
      check(rejected(await request(f,{...input,headers:{Origin:'http://127.0.0.1:1'}})));
      let settled=false;const pending=request(f,input).then(r=>{settled=true;return r;});
      await deadline(tty.entered);check(!settled);
      check(rejected(await request(f,input)));check(!settled);
      tty.yes();const approved=await pending;check(approved.status===200&&approved.complete);
      const value=JSON.parse(approved.body);check(value.operation==='close'&&/^[a-f0-9]{64}$/.test(value.capability));
      tty.noLeak(value.capability);tty.clean();
      const headers={'X-Onz-Capability':value.capability};
      for(const body of ['{"":true}','{"extra":true}','{"":true,"":false}','{'])
        check((await request(f,{url:'/close',headers,body})).status===403);
      // Duplicate known keys, including escaped spellings, rejected over native HTTP.
      for(const body of ['{"requestId":"'+proof+'","requestId":"'+proof+'"}',
        '{"requestId":"'+proof+'","request\\u0049d":"'+proof+'"}'])
        check((await request(f,{body})).status===403);
      const closing=await request(f,{url:'/close',headers,body:'{}'});
      check(closing.status===200&&closing.complete&&closing.body==='{"closed":true}');
      await until(()=>!f.server.listening);
      check(rejected(await request(f,{url:'/close',headers})));
      await stop(f);
    });
    await run('incorrect confirmation, explicit denial and terminal EOF',async()=>{
      for(const mode of ['incorrect','denial','EOF']){
        const tty=terminal(),f=await fixture(tty.approve),{pending}=await begin(f,tty);
        if(mode==='EOF')tty.input.emit('end');else tty.input.emit('data',mode==='denial'?'DENY\n':'APPROVE wrong http://127.0.0.1:1\n');
        const r=await pending;check(r.status===403&&!r.body.includes('capability'));tty.clean();await stop(f);
      }
    });
    await run('one real 30 second challenge expiration denies late approval',async()=>{
      const tty=terminal(),f=await fixture(tty.approve),beginAt=performance.now();
      const input=await pairInput(f);
      const pending=request(f,{...input,inactivity:35000,waitMs:38000});
      await deadline(tty.entered);const r=await pending;
      check(performance.now()-beginAt>=30000&&r.status===403&&!r.body.includes('capability'));
      tty.clean();tty.yes();await stop(f);
    });
    await run('disconnect pending approval cancels terminal and late input',async()=>{
      const tty=terminal(),f=await fixture(tty.approve),input=await pairInput(f);
      const r=await raw(f,'POST /pair HTTP/1.1\r\nHost: '+f.host+'\r\nOrigin: '+f.origin+
        '\r\nSec-Fetch-Site: same-origin\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(input.body)+'\r\n\r\n'+input.body,{wait:false});
      await deadline(tty.entered);await destroyClient(r.socket);await until(()=>tty.input.listenerCount('data')===0);
      tty.yes();tty.clean();check(rejected(await request(f,input)));await stop(f);
    });
    await run('shutdown pending approval invalidates immediately and is idempotent',async()=>{
      const tty=terminal(),f=await fixture(tty.approve),{pending}=await begin(f,tty);
      const a=f.coordinator.stop(),b=f.coordinator.stop();check(a===b);await deadline(a,3500);
      const r=await pending;check(rejected(r)&&!String(r.body).includes('capability'));
      tty.clean();tty.yes();check(!f.server.listening);check(rejected(await request(f)));await stop(f);
    });
    await run('native framing rejects without killing coordinator',async()=>{
      const f=await fixture();
      // Only fixed labels, validated status numbers and lifecycle booleans leave this group.
      // Never serialize responses, headers, bodies or caught exception values.
      const diagnostic={group:'native-framing',phase:'malformed-http',outcome:'failed',
        malformedHttp:'not-completed',followUpGet:'not-attempted',followUpStatus:null,
        listeningBeforeMalformed:f.server.listening,listeningAfterMalformed:null,
        listeningAfterFollowUp:null,shutdown:'not-attempted',listeningAtEnd:null};
      try {
        const r=await raw(f,'POST /pair HTTP/1.1\r\nHost: '+f.host+'\r\nContent-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n');
        diagnostic.listeningAfterMalformed=f.server.listening;
        diagnostic.malformedHttp=r===''?'empty-close':r.startsWith('HTTP/1.1 4')?'http-4xx':'unexpected-response';
        diagnostic.phase='malformed-http-assertion';
        check(r===''||r.startsWith('HTTP/1.1 4'));
        check(diagnostic.listeningBeforeMalformed===true&&diagnostic.listeningAfterMalformed===true);
        diagnostic.phase='follow-up-get';
        diagnostic.followUpGet='not-completed';
        const followUp=await request(f,{url:'/',method:'GET',body:''});
        diagnostic.listeningAfterFollowUp=f.server.listening;
        diagnostic.followUpGet=followUp.rejected===true?'transport-rejected':'response';
        diagnostic.followUpStatus=Number.isInteger(followUp.status)&&followUp.status>=100&&followUp.status<=599?followUp.status:null;
        diagnostic.phase='follow-up-get-assertion';
        check(followUp.status===200&&followUp.complete&&diagnostic.listeningAfterFollowUp===true);
        diagnostic.phase='shutdown';
        diagnostic.shutdown='failed';
        await stop(f);
        diagnostic.shutdown='passed';
        diagnostic.phase='complete';
        diagnostic.outcome='passed';
      } finally {
        diagnostic.listeningAtEnd=f.server.listening;
        console.log(JSON.stringify(diagnostic));
      }
    });
    await run('actual server socket and response error events initiate fatal shutdown',async()=>{
      for(const fault of ['socket','response']){
        const f=await fixture(async()=>false,{},fault);
        // Fixed labels and lifecycle booleans only; never expose caught errors or I/O data.
        const diagnostic={group:'fatal-io',fault,phase:'request',outcome:'failed',
          requestRejected:null,listening:null,acceptedSocketsClosed:null};
        try {
          const result=await request(f);
          diagnostic.requestRejected=rejected(result);
          diagnostic.phase='request-rejection-assertion';
          check(diagnostic.requestRejected);
          // No explicit stop until automatic listener closure and socket destruction are established.
          diagnostic.phase='automatic-shutdown';
          await until(()=>!f.server.listening&&accepted.size===0);
          diagnostic.phase='shutdown-completion';
          await stop(f);
          diagnostic.phase='complete';diagnostic.outcome='passed';
        } finally {
          diagnostic.listening=f.server.listening;
          diagnostic.acceptedSocketsClosed=accepted.size===0;
          console.log(JSON.stringify(diagnostic));
        }
      }
    });
  } finally {
    try {await cleanup();} finally {clearTimeout(watchdog);}
    check(clients.size===0&&accepted.size===0);
    for(const server of servers)check(!server.listening);
    console.log(JSON.stringify({passedGroups:passed,failedGroups:failed,plannedClientConnections:PLANNED_CONNECTIONS,
      totalClientConnections:total,peakConcurrentClientSockets:peak,elapsedMs:Math.round(performance.now()-startedAt),allOwnedResourcesClosed:true}));
  }
});
