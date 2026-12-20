import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptStore} from './mabolla-receipt-store.mjs';
const lock='mabolla-testnet-first-inference-v1',tag='mabolla-testnet-first-receipt-v1';
const commit='1'.repeat(40),lockId='2'.repeat(40),id='3'.repeat(40);
const channel='0x'+'a'.repeat(64),miner='5'.repeat(48);
const env={GITHUB_SHA:commit,GITHUB_RUN_ID:'77',GITHUB_RUN_ATTEMPT:'1',
  GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
  GITHUB_EVENT_NAME:'workflow_dispatch'};
const record={channel,miner,model:'0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087',
  root:'0x'+'b'.repeat(64),outputHash:'0x'+'c'.repeat(64),gn:'3'};
const opts={githubToken:'x'.repeat(25),env,channel,miner,escrow:9n,offerNonce:2n};
const ref=(name,sha)=>({ref:'refs/tags/'+name,object:{type:'tag',sha}});
const intent={run:'77',genesis:'918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800',
  wallet:'5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn',miner,offerNonce:'2',escrowRaw:'9',channel};
test('dispatch context restricted',()=>{
  for(const change of [{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_REF:'refs/heads/test'},{GITHUB_EVENT_NAME:'push'}])
    assert.throws(()=>receiptStore({...opts,env:{...env,...change}}));
});
for(const mode of ['ok','extra','badGn','wrongLock','existing','redirect','conflict','timeout','changed','readOnly']){
  test('commitment: '+mode,async()=>{
    let writes=0,stored;
    const request=async(url,o)=>{
      assert.equal(o.redirect,'error');
      const base='https://api.github.com/repos/Mabolla/technocore-task-relay/git/';
      assert(url.startsWith(base));
      const path=url.slice(base.length);
      let status=200,data;
      if(o.method==='POST'){
        writes++;status=201;
        const body=JSON.parse(o.body);
        if(path==='tags'){
          assert.deepEqual(JSON.parse(body.message),{run:'77',lockId,receipt:record});
          data=stored={sha:id,tag,object:{type:'commit',sha:commit},message:body.message};
        }else{
          assert.equal(path,'refs');
          assert.deepEqual(body,{ref:'refs/tags/'+tag,sha:id});
          if(mode==='timeout')throw Error('simulated');
          if(mode==='conflict')status=422;
          data=ref(tag,id);
        }
      }else if(path==='ref/tags/'+lock)data=ref(lock,lockId);
      else if(path==='tags/'+lockId)data={sha:lockId,tag:lock,object:{type:'commit',sha:commit},
        message:JSON.stringify({...intent,run:mode==='wrongLock'?'78':'77'})};
      else if(path==='matching-refs/tags/'+tag)data=mode==='existing'?[ref(tag,id)]:[];
      else if(path==='ref/tags/'+tag)data=ref(tag,id);
      else if(path==='tags/'+id)data=mode==='changed'?{...stored,message:'{}'}:stored;
      else throw Error('unknown route');
      return {status,redirected:mode==='redirect',json:async()=>data};
    };
    const s=receiptStore({...opts,request});
    if(mode==='ok'){
      assert.deepEqual(await s.persist(record),record);
      assert.deepEqual(await s.reconcile(),record);
    }else if(mode==='readOnly')await assert.rejects(s.reconcile());
    else await assert.rejects(s.persist(mode==='extra'?{...record,raw:'excluded'}:
      mode==='badGn'?{...record,gn:'03'}:record));
    await assert.rejects(s.persist(record));
    assert.equal(writes,['ok','conflict','timeout','changed'].includes(mode)?2:0);
  });
}
