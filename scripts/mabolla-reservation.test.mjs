import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reservedGate} from './mabolla-reservation.mjs';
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
