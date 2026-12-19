import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reservedGate} from './mabolla-reservation.mjs';
import {githubGate} from './mabolla-github-lock.mjs';
import {readFileSync} from 'node:fs';
const root=new URL('../.flop-reviewed/',import.meta.url);
const pkg=JSON.parse(readFileSync(new URL('package-lock.json',root))).packages['node_modules/@flop-labs/sdk'];
assert(pkg.version==='0.16.0' && pkg.integrity==='sha512-U61dXVyXnxchYP/yvIsphH/5RAFb4Dp0kPZSyv3HYN9p77BXFp2bP3TIVur2CAQmE184T6eclpHrq779Llvupw==');
const sdk=file=>import(new URL('node_modules/@flop-labs/sdk/dist/compute-channel/'+file+'.js',root));
const {channelIdV1}=await sdk('transcript');
const {offerOpenCall}=await sdk('chain');
const {decodeAddress,encodeAddress}=await import(new URL('node_modules/@polkadot/util-crypto/index.js',root));
const modelHash=Buffer.from('263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087','hex');
const offer={miner:'5GWuVgcoBp6C6ADhqdzbPzFF3LjPJmXonj6GjVrFZu95BQx5',modelHash,
  precision:2,enclaveKey:Buffer.alloc(32,2),minEscrow:50n,maxTurns:1,maxDuration:60n,
  reattestEvery:1,capacityHint:1,expiry:20n,nonce:99n,feeProfile:1};
const minerSignature=Buffer.alloc(64,3);
const call=offerOpenCall({offer,minerSignature,measuredRoot:modelHash,
  decodePolicyHash:Buffer.from('863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f','hex'),
  agentKey:Buffer.alloc(32,1),escrow:50n,agentSignature:Buffer.alloc(64,4)});
const plan={offer:call[1][0],minerSignature,approvedTotal:55n,feeReserve:5n};
function simulation(mode='ok'){
  const refs=new Set(), records=[];
  let refreshes=0;
  async function post(url,body){
    if(url.endsWith('/tags')){
      records.push(JSON.parse(body.message));
      return {status:201,data:{...body,sha:'b'.repeat(40),object:{sha:body.object,type:'commit'}}};
    }
    assert(url.endsWith('/refs'));
    if(refs.has(body.ref))return {status:422};
    if(mode==='denied')return {status:403};
    refs.add(body.ref);
    if(mode==='timeout')throw Error('timeout');
    return {status:201,data:{ref:body.ref,object:{type:'tag',sha:body.sha}}};
  }
  const run=(id,attempt='1')=>reservedGate(plan,{post,decodeAddress,encodeAddress,channelIdV1,
    env:{GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:id,GITHUB_RUN_ATTEMPT:attempt,GITHUB_SHA:'a'.repeat(40)},
    refresh:async r=>{
      refreshes++;
      return {...r,height:19n,free:56n,reserved:0n,minimum:1n,fee:4n,
        freshProof:mode!=='stale',noPriorSession:mode!=='active'};
    }})(...call);
  return {run,refs,records,count:()=>refreshes};
}
test('real SDK call shape; two isolated gates, one ref',async()=>{
  const s=simulation();
  const res=await Promise.allSettled([s.run('10'),s.run('11')]);
  assert.equal(res.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(s.count(),1);
  assert.equal(s.refs.size,1);
  assert.equal(s.records[0].channel,s.records[1].channel);
  assert.deepEqual(Object.keys(s.records[0]),['run','genesis','wallet','miner','offerNonce','escrowRaw','channel']);
});
for(const mode of ['timeout','active','stale','denied'])test(mode,async()=>{
  const s=simulation(mode);
  await assert.rejects(s.run('10'));
  assert.equal(s.refs.size,mode==='denied'?0:1);
  assert.equal(s.count(),['timeout','denied'].includes(mode)?0:1);
});
test('rerun blocked before persistence',()=>{
  const s=simulation();
  assert.throws(()=>s.run('10','2'));
  assert.equal(s.records.length,0);
});
function transport(mode){
  const calls=[];
  let tag,ref,checks=0;
  const request=async(url,init)=>{
    calls.push(init.method);
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    assert(url.startsWith('https://api.github.com/repos/Mabolla/technocore-task-relay/git/'));
    const body=init.body && JSON.parse(init.body);
    const response=(data,status=body?201:200)=>({status,json:async()=>data});
    if(body && url.endsWith('/tags')){
      tag={...body,object:{type:'commit',sha:body.object},sha:'b'.repeat(40)};
      return response(tag);
    }
    if(body && url.endsWith('/refs')){
      ref={ref:body.ref,object:{type:'tag',sha:body.sha}};
      if(mode==='lost') throw Error('private server error');
      return response(ref,typeof mode==='number'?mode:201);
    }
    if(url.endsWith('/ref/tags/mabolla-testnet-first-inference-v1'))
      return response(mode==='wrongRef'?{...ref,ref:'other'}:ref);
    assert(url.endsWith('/tags/'+'b'.repeat(40)));
    return response(mode==='wrongMessage'?{...tag,message:'other'}:tag);
  };
  const gate=githubGate(plan,{githubToken:'fixture'.repeat(4),request,decodeAddress,encodeAddress,channelIdV1,
    env:{GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:'42',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40)},
    refresh:async r=>{
      checks++;
      return {...r,height:19n,free:56n,reserved:0n,minimum:1n,fee:4n,freshProof:true,noPriorSession:true};
    }});
  return {calls,run:()=>gate(...call),checks:()=>checks};
}
test('read back both ref and annotation before final refresh',async()=>{
  const t=transport('ok');
  await t.run();
  assert.deepEqual(t.calls,['POST','POST','GET','GET']);
  assert.equal(t.checks(),1);
});
for(const mode of [302,403,409,422,429,503,'lost','wrongRef','wrongMessage']){
  test('transport stops on '+mode,async()=>{
    const t=transport(mode);
    await assert.rejects(t.run(),/Reservation outcome unknown/);
    await assert.rejects(t.run());
    assert.equal(t.checks(),0);
    assert.equal(t.calls.filter(x=>x==='POST').length,2);
  });
}
