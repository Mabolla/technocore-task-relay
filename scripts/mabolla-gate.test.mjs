import {singleOfferGate} from './mabolla-gate.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const method='openChannelWithProfiledOffer';
function fixture(extra={}) {
  const model=Buffer.from('263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087','hex');
  const policy=Buffer.from('863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f','hex');
  const offer={miner:'fixture',model_hash:model,precision:2,enclave_key:Buffer.alloc(32,2),
    min_escrow:50n,sla:{max_turns:1,max_duration:60n,reattest_every:1},
    capacity_hint:1,expiry:20n,nonce:99n,forward:null};
  const minerSignature=Buffer.alloc(64,3);
  const gate=singleOfferGate({offer,minerSignature,approvedTotal:55n,feeReserve:5n,
    refreshAndReserve:async r=>{
      assert.deepEqual(Object.keys(r).sort(),['escrow','miner','nonce']);
      return {height:19n,free:56n,reserved:0n,minimum:1n,fee:4n,lockAcquired:true,
        freshProof:true,noPriorSession:true,...extra};
    }});
  return {gate,args:[offer,minerSignature,model,policy,Buffer.alloc(32,1),50n,Buffer.alloc(64,1),'Standard',1]};
}
test('only one invocation can pass',async()=>{
  const {gate,args}=fixture();
  const results=await Promise.allSettled([gate(method,args),gate(method,args)]);
  assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected']);
});
for(const [name,change] of Object.entries({
  force:a=>'forceOpen',nonce:a=>{a[0].nonce++},miner:a=>{a[0].miner='other'},
  signature:a=>{a[1][0]++},policy:a=>{a[3][0]++},escrow:a=>{a[5]++},profile:a=>{a[8]=0}
})) test(name,async()=>{
  const {gate,args}=fixture();
  await assert.rejects(gate(change(args)??method,args));
  await assert.rejects(gate(method,args));
});
for(const [key,value] of Object.entries({height:20n,fee:6n,free:55n,reserved:1n,
  minimum:0n,lockAcquired:false,noPriorSession:false,freshProof:false})){
  test(key,async()=>{
    const {gate,args}=fixture({[key]:value});
    await assert.rejects(gate(method,args));
  });
}
