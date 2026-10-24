'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createTerminalApproval}=require('./terminal-approval');
const label='0123456789abcdef',origin='http://127.0.0.1:45678';
function fixture(options={}){
  const input=new EventEmitter(),output=new EventEmitter(),interrupts=new EventEmitter(),tasks=new Map();let id=0,text='';
  Object.assign(input,{isTTY:true,readableFlowing:false,resume(){this.readableFlowing=true;},pause(){this.readableFlowing=false;}});
  output.isTTY=true;output.write=value=>{text+=value;};
  const controller=new AbortController();
  const approve=createTerminalApproval({input,output,interrupts,setTimer:(fn)=>{tasks.set(++id,fn);return id;},clearTimer:id=>tasks.delete(id),...options});
  return {input,output,interrupts,controller,approve,context:{label,origin,signal:controller.signal},
    text:()=>text,tick:()=>{for(const [id,fn]of [...tasks]){tasks.delete(id);fn();}},
    clean(){assert.equal(tasks.size,0);for(const e of ['data','end','close'])assert.equal(input.listenerCount(e),0);
      assert.ok(input.listenerCount('error')<=1);assert.ok(output.listenerCount('error')<=1);
      const successor=()=>{};input.on('error',successor);output.on('error',successor);
      approve.dispose();approve.dispose();
      assert.deepEqual(input.listeners('error'),[successor]);assert.deepEqual(output.listeners('error'),[successor]);
      input.removeListener('error',successor);output.removeListener('error',successor);
      assert.equal(interrupts.listenerCount('SIGINT'),0);assert.equal(interrupts.listenerCount('SIGTERM'),0);}};
}
test('factory/import have no terminal side effects or automatic approval',()=>{
  const f=fixture();assert.equal(f.text(),'');assert.equal(f.input.listenerCount('data'),0);f.clean();
});
test('exact affirmative label AND origin confirmation is required; output contains only public context',async()=>{
  const f=fixture();const p=f.approve({...f.context,capability:'PRIVATE_CAPABILITY',privateKey:'PRIVATE_KEY'});
  let issued=false;p.then(()=>{issued=true;});await Promise.resolve();assert.equal(issued,false);
  assert.ok(f.text().includes(label)&&f.text().includes(origin));assert.ok(!f.text().includes('PRIVATE_'));
  f.input.emit('data','APPROVE '+label+' ');f.input.emit('data',origin+'\r\n');assert.equal(await p,true);f.clean();
  assert.equal(await f.approve(f.context),false);
});
for(const [name,value] of [['blank','\n'],['yes only','yes\n'],['wrong label','APPROVE ffffffffffffffff '+origin+'\n'],
  ['wrong origin','APPROVE '+label+' http://127.0.0.1:1\n'],['extra fields','APPROVE '+label+' '+origin+' extra\n'],
  ['cancel byte','\u0003'],['multiple lines','APPROVE '+label+' '+origin+'\nother\n'],['oversized','x'.repeat(257)]])
test('denies '+name,async()=>{const f=fixture();const p=f.approve(f.context);f.input.emit('data',value);assert.equal(await p,false);f.clean();});
for(const event of ['end','close','error'])test('denies terminal '+event,async()=>{
  const f=fixture();const p=f.approve(f.context);f.input.emit(event,Error('PRIVATE_ERROR'));assert.equal(await p,false);f.clean();
});
for(const event of ['SIGINT','SIGTERM'])test('denies '+event+' cancellation',async()=>{
  const f=fixture();const p=f.approve(f.context);f.interrupts.emit(event);assert.equal(await p,false);f.clean();
});
test('timeout and late affirmative input cannot approve',async()=>{
  const f=fixture();const p=f.approve(f.context);f.tick();assert.equal(await p,false);
  f.input.emit('data','APPROVE '+label+' '+origin+'\n');assert.equal(await f.approve(f.context),false);f.clean();
});
test('session abort invalidates pending approval and removes listeners',async()=>{
  const f=fixture();const p=f.approve(f.context);f.controller.abort();assert.equal(await p,false);f.clean();
});
test('concurrent or cross-session reuse cannot approve a second request',async()=>{
  const f=fixture();const first=f.approve(f.context);
  assert.equal(await f.approve({...f.context,label:'ffffffffffffffff'}),false);
  f.input.emit('data','APPROVE '+label+' '+origin+'\n');assert.equal(await first,true);f.clean();
});
test('missing, malformed, external, or already aborted contexts fail closed without output',async()=>{
  for(const context of [undefined,{}, {label:'bad',origin}, {label,origin:'https://external.invalid'},
    {label,origin,signal:{aborted:true}}]){const f=fixture();assert.equal(await f.approve(context),false);assert.equal(f.text(),'');f.clean();}
});
test('piped input, non-TTY output and an occupied input stream are rejected',async()=>{
  for(const mode of ['input','output','occupied']){const f=fixture();
    if(mode==='occupied')f.input.on('data',()=>{});else f[mode].isTTY=false;
    assert.equal(await f.approve(f.context),false);assert.equal(f.text(),'');
    if(mode==='occupied')f.input.removeAllListeners('data');f.clean();}
});
test('output errors and exceptions deny with no raw exception logging',async()=>{
  for(const mode of ['event','throw']){const f=fixture();if(mode==='throw')f.output.write=()=>{throw Error('PRIVATE_ERROR');};
    const p=f.approve(f.context);if(mode==='event')f.output.emit('error',Error('PRIVATE_ERROR'));
    assert.equal(await p,false);assert.ok(!f.text().includes('PRIVATE_ERROR'));f.clean();}
});
test('invalid terminal deadlines reject configuration',()=>{
  for(const timeoutMs of [0,30001,NaN,1.5])assert.throws(()=>createTerminalApproval({timeoutMs}),/APPROVAL_REJECTED/);
});

test('incomplete cancellation interfaces and already ended streams fail closed',async()=>{
  const f=fixture();assert.equal(await f.approve({label,origin,signal:{aborted:false,addEventListener(){}}}),false);f.clean();
  for(const property of ['readableEnded','destroyed']){const g=fixture();g.input[property]=true;
    assert.equal(await g.approve(g.context),false);assert.equal(g.text(),'');g.clean();}
});

for(const outcome of ['approval','denial','timeout','abort','end','close','input error','output error'])
test('owns repeated and delayed terminal errors after '+outcome,async()=>{
  const f=fixture();const p=f.approve(f.context);
  if(outcome==='approval')f.input.emit('data','APPROVE '+label+' '+origin+'\n');
  else if(outcome==='denial')f.input.emit('data','no\n');
  else if(outcome==='timeout')f.tick();
  else if(outcome==='abort')f.controller.abort();
  else if(outcome==='input error')f.input.emit('error',Error('PRIVATE_ERROR'));
  else if(outcome==='output error')f.output.emit('error',Error('PRIVATE_ERROR'));
  else f.input.emit(outcome);
  for(let i=0;i<3;i++){
    assert.doesNotThrow(()=>f.input.emit('error',Error('PRIVATE_ERROR')));
    assert.doesNotThrow(()=>f.output.emit('error',Error('PRIVATE_ERROR')));
  }
  assert.equal(await p,outcome==='approval');
  await new Promise(resolve=>setImmediate(resolve));
  for(let i=0;i<3;i++){
    f.input.emit('error',Error('PRIVATE_ERROR'));f.output.emit('error',Error('PRIVATE_ERROR'));
  }
  assert.equal(await f.approve(f.context),false);
  assert.ok(!f.text().includes('PRIVATE_ERROR'));f.clean();
});

test('disposal requires both successor owners and cancels a pending request',async()=>{
  const f=fixture();const p=f.approve(f.context);
  assert.throws(()=>f.approve.dispose(),/TERMINAL_ERROR_OWNER_REQUIRED/);
  let inputErrors=0,outputErrors=0;
  const onInput=()=>{inputErrors++;},onOutput=()=>{outputErrors++;};
  f.input.on('error',onInput);
  assert.throws(()=>f.approve.dispose(),/TERMINAL_ERROR_OWNER_REQUIRED/);
  assert.equal(f.output.listenerCount('error'),1);
  f.output.on('error',onOutput);f.approve.dispose();f.approve.dispose();
  assert.equal(await p,false);
  assert.deepEqual(f.input.listeners('error'),[onInput]);
  assert.deepEqual(f.output.listeners('error'),[onOutput]);
  f.input.emit('error',Error('late'));f.output.emit('error',Error('late'));
  assert.equal(inputErrors,1);assert.equal(outputErrors,1);
  f.input.removeListener('error',onInput);f.output.removeListener('error',onOutput);
  f.clean();assert.equal(await f.approve(f.context),false);
});

test('dispose before use prevents approval without acquiring terminal ownership',async()=>{
  const f=fixture();f.approve.dispose();
  assert.equal(await f.approve(f.context),false);assert.equal(f.text(),'');f.clean();
});
