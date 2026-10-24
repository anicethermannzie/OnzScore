'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createSession,STATES} = require('./coordinator-session');
const origin='http://127.0.0.1:45678', proof='a'.repeat(64);
function clock() {
  let time=0,id=0;const tasks=new Map();
  return {now:()=>time,setTimer:(fn,ms)=>{tasks.set(++id,{fn,at:time+ms});return id;},
    clearTimer:id=>tasks.delete(id),tick(ms){time+=ms;for(const [key,t] of [...tasks])if(t.at<=time){tasks.delete(key);t.fn();}},count:()=>tasks.size};
}
function fixture(approvePair=async()=>true) {
  const c=clock();let byte=0;
  return {c,s:createSession({origin,approvePair,randomBytes:n=>Buffer.alloc(n,++byte),...c})};
}
function challenge(s){return s.createChallenge(proof,origin);}
function pair(s){const {label}=challenge(s);return s.pair(label,proof,origin);}
test('missing owner callback rejects; later states remain vocabulary only',()=>{
  assert.throws(()=>createSession({origin}),/SESSION_REJECTED/);assert.ok(STATES.includes('Sending'));
});
test('stage A returns only non-secret label and never requests approval or issues capability',()=>{
  let calls=0;const {s,c}=fixture(()=>{calls++;return true;});
  assert.deepEqual(Object.keys(challenge(s)),['label']);assert.equal(calls,0);assert.equal(s.state(),'AwaitingPair');
  assert.throws(()=>s.consumeClose(proof,origin),/SESSION_REJECTED/);s.close();assert.equal(c.count(),0);
});
test('approval context excludes proof and capability; issued capability is 256 bits',async()=>{
  let context;const {s,c}=fixture(value=>{context=value;return true;});const result=await pair(s);
  assert.deepEqual(Object.keys(context).sort(),['label','origin','signal']);assert.equal(context.origin,origin);
  assert.match(result.capability,/^[a-f0-9]{64}$/);assert.equal(result.operation,'close');assert.equal(s.state(),'Paired');
  s.close();assert.equal(c.count(),0);
});
test('duplicate and simultaneous challenge creation are rejected synchronously',async()=>{
  const {s}=fixture();const first=challenge(s);
  assert.throws(()=>challenge(s),/SESSION_REJECTED/);
  const results=await Promise.allSettled([Promise.resolve().then(()=>challenge(s)),Promise.resolve().then(()=>challenge(s))]);
  assert.ok(results.every(r=>r.status==='rejected'));await s.pair(first.label,proof,origin);s.close();
});
test('wrong origin, malformed proof, missing stage A, label substitution and wrong session fail',async()=>{
  const {s}=fixture(),other=fixture().s;
  assert.throws(()=>s.createChallenge(proof,'http://127.0.0.1:1'),/SESSION_REJECTED/);
  for(const value of ['',undefined,'x'.repeat(64)])assert.throws(()=>s.createChallenge(value,origin),/SESSION_REJECTED/);
  await assert.rejects(s.pair('0'.repeat(16),proof,origin),/SESSION_REJECTED/);
  const {label}=challenge(s);
  for(const args of [['0'.repeat(16),proof,origin],[label,'b'.repeat(64),origin],[label,proof,'http://127.0.0.1:1']])
    await assert.rejects(s.pair(...args),/SESSION_REJECTED/);
  await assert.rejects(other.pair(label,proof,origin),/SESSION_REJECTED/);
  await s.pair(label,proof,origin);s.close();other.close();
});
test('same label in another session still requires its own browser proof',async()=>{
  const a=fixture().s,b=fixture().s;const left=a.createChallenge(proof,origin),right=b.createChallenge('b'.repeat(64),origin);
  assert.equal(left.label,right.label); // Deliberately identical mocked RNG across sessions.
  await assert.rejects(b.pair(left.label,proof,origin),/SESSION_REJECTED/);a.close();b.close();
});
test('challenge expires after 30 seconds even before a waiting request',async()=>{
  const {s,c}=fixture();const {label}=challenge(s);c.tick(30000);
  await assert.rejects(s.pair(label,proof,origin),/SESSION_REJECTED/);assert.equal(s.state(),'Closed');assert.equal(c.count(),0);
});
test('deadline starts at challenge creation, not when approval begins',async()=>{
  let approve;const {s,c}=fixture(()=>new Promise(r=>{approve=r;}));const {label}=challenge(s);
  c.tick(29000);const p=s.pair(label,proof,origin);await Promise.resolve();c.tick(1000);
  await assert.rejects(p,/SESSION_REJECTED/);approve(true);await Promise.resolve();assert.equal(s.state(),'Closed');
});
test('owner errors and nonboolean approvals fail closed with sanitized errors',async()=>{
  for(const approve of [()=>false,()=>undefined,()=>'true',()=>{throw Error('PRIVATE_TOKEN');}]){
    const {s}=fixture(approve);await assert.rejects(pair(s),{message:'SESSION_REJECTED'});assert.equal(s.state(),'Closed');
  }
});
test('sole waiting request receives capability; concurrent wait cannot steal approval',async()=>{
  let approve,calls=0;const {s}=fixture(()=>{calls++;return new Promise(r=>{approve=r;});});const {label}=challenge(s);
  const first=s.pair(label,proof,origin);let issued=false;first.then(()=>{issued=true;});
  await assert.rejects(s.pair(label,proof,origin),/SESSION_REJECTED/);assert.equal(issued,false);assert.equal(calls,1);
  approve(true);const result=await first;assert.match(result.capability,/^[a-f0-9]{64}$/);
  await assert.rejects(s.pair(label,proof,origin),/SESSION_REJECTED/);s.close();
});
test('capability remains origin bound and atomically consumed; replay fails',async()=>{
  const {s}=fixture();const {capability}=await pair(s);
  assert.throws(()=>s.consumeClose(capability,'http://127.0.0.1:1'),/SESSION_REJECTED/);
  assert.throws(()=>s.consumeClose('0'.repeat(64),origin),/SESSION_REJECTED/);
  assert.deepEqual(s.consumeClose(capability,origin),{closed:true});
  assert.throws(()=>s.consumeClose(capability,origin),/SESSION_REJECTED/);
});
test('closure cancels waiting approval and late approval cannot revive it',async()=>{
  let approve;const {s,c}=fixture(()=>new Promise(r=>{approve=r;}));const p=pair(s);await Promise.resolve();s.close();
  await assert.rejects(p,/SESSION_REJECTED/);approve(true);await Promise.resolve();assert.equal(s.state(),'Closed');
  assert.throws(()=>challenge(s),/SESSION_REJECTED/);assert.equal(c.count(),0);
});
test('lifetime expiry invalidates issued capability',async()=>{
  const {s,c}=fixture();const {capability}=await pair(s);c.tick(600000);
  assert.equal(s.state(),'Closed');assert.throws(()=>s.consumeClose(capability,origin),/SESSION_REJECTED/);
});
test('invalid injected random output cannot create a challenge or capability',async()=>{
  const c=clock();const s=createSession({origin,approvePair:()=>true,randomBytes:()=>Buffer.alloc(1),...c});
  assert.throws(()=>challenge(s),/SESSION_REJECTED/);assert.equal(s.state(),'Closed');assert.equal(c.count(),0);
  let calls=0;const other=createSession({origin,approvePair:()=>true,randomBytes:n=>Buffer.alloc(++calls===1?n:1),...c});
  await assert.rejects(pair(other),/SESSION_REJECTED/);assert.equal(other.state(),'Closed');assert.equal(c.count(),0);
});
module.exports={clock};
