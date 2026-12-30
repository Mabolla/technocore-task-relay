import {filterRows,inspect,checkCandidate,twelveTurnFloor,reconcileOpening} from './mabolla-offers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const offer={modelHash:'0x2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55',miner:'5'.repeat(48),maxTurns:1,capacityHint:1,precision:2,minEscrow:'1'};
const check=(delta={},facts={})=>filterRows([{offer:{...offer,...delta},onChainFacts:{active:true,blacklisted:false,...facts}}],10n).length;
assert.equal(check(),1);
assert.equal(check({maxTurns:1024}),1);
for(const d of [{minEscrow:'10'},{minEscrow:'0'},{minEscrow:1},{minEscrow:'1e2'},{precision:1},{modelHash:'other'},{forward:true},{capacityHint:0},{maxTurns:0},{miner:'bad'}])assert.equal(check(d),0);
assert.equal(check({},{blacklisted:true}),0);
assert.equal(check({},{active:false}),0);
assert.throws(()=>filterRows(Array(101),10n));
console.log('15 mailbox filter checks passed');

const candidate={hash:offer.modelHash,precision:'BF16',measuredRoot:offer.modelHash,
  policy:'0xe991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9'};
function fixture(letter,count=10,fraud=0,venue=null){
  return {venue,offer:{...offer,miner:'5'.repeat(47)+letter,nonce:'7'},
    onChainFacts:{active:true,blacklisted:false,reliability:{
      settledCount:count,timeoutCount:1,voidedCount:0,fraudUpheld:fraud}}};
}
test('venue cannot displace eligible miners; SDK matches are bound to the offer',async t=>{
  const good=fixture('D'),bad=['A','B','C'].map(k=>fixture(k,10,1,{}));
  const missing=fixture('M');delete missing.onChainFacts.reliability;
  let data;
  t.mock.method(globalThis,'fetch',async()=>Response.json({data}));
  async function select(rows){
    data=rows;
    const result=await inspect({},[candidate],10n,{listDirectSessionOffers:async({miner})=>{
      const base={...offer,miner,modelHash:Buffer.from(candidate.hash.slice(2),'hex'),feeProfile:1,nonce:7n,minEscrow:1n};
      return {finalizedBlock:12n,offers:[{},{miner:'other'},{feeProfile:0},{nonce:6n},{forward:true},
        {modelHash:Buffer.alloc(32)}].map(delta=>({offer:{...base,...delta}}))};
    }});
    assert.equal(result.executionAllowed,false);
    for(const sample of result.samples)assert.equal(sample.signedMatches,1);
    return result.samples.map(x=>x.miner.slice(-1)).join('');
  }
  assert.equal(await select([...bad,good]),'D');
  assert.equal(await select(bad),'');
  assert.equal(await select([missing,fixture('Z',0)]),'');
  assert.equal(await select([good,fixture('D',1)]),'');
  assert.equal(await select([good,good,fixture('F',4,0,{}),fixture('G',6),fixture('H',80)]),'HDG');
});
for(const mode of ['clean','nonce','reserved','frozen','used','channel','unknown','rpc']){
  test('finalized candidate: '+mode,async()=>{
    const number=k=>({toBigInt:()=>mode===k?1n:0n});
    const account={nonce:number('nonce'),data:{reserved:number('reserved'),frozen:number('frozen')}};
    const id=Buffer.alloc(32,1);
    const view={query:{system:{account:w=>{assert.equal(w,'wallet');return account;}},computeChannel:{
      usedOfferNonces:(m,n)=>{assert.equal(m,'miner');assert.equal(n,7n);return {isSome:mode==='used'};},
      channels:key=>{assert.deepEqual(key,id);if(mode==='rpc')throw Error('offline');
        return mode==='unknown'?{}:{isSome:mode==='channel'};}
    }}};
    const result=checkCandidate(view,'wallet','miner',7n,id);
    if(mode==='clean')assert.equal(await result,account);
    else await assert.rejects(result,mode==='rpc'?/offline/:/RECONCILE/);
  });
}

test('12-turn discovery: inclusive ceiling, verified terms before counting',async t=>{
  const row=fixture('D');
  Object.assign(row.offer,{maxTurns:12,feeProfile:1,minEscrow:'2000000000000000000'});
  assert.equal(twelveTurnFloor(row.offer),true);
  for(const minEscrow of ['1830000000000000000','1980000000000000000'])
    assert.equal(twelveTurnFloor({...row.offer,minEscrow}),true);
  assert.equal(twelveTurnFloor({...row.offer,minEscrow:'1000000000000000000'}),true);
  for(const delta of [{maxTurns:11},{minEscrow:'2000000000000000001'},{forward:true},{feeProfile:2},{capacityHint:0}])
    assert.equal(twelveTurnFloor({...row.offer,...delta}),false);
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:[fixture('A',80),fixture('B',60),fixture('C',50),row]}));
  for(const turns of [11,12,13]){
    const out=await inspect({},[candidate],3n*10n**18n,{listDirectSessionOffers:async({miner})=>({
      finalizedBlock:90n,offers:[{offer:{...row.offer,miner,nonce:7n,minEscrow:2000000000000000000n,
        modelHash:Buffer.from(candidate.hash.slice(2),'hex'),maxTurns:turns}}]})});
    assert.equal(out.samples[0].miner,row.offer.miner);
    assert.equal(out.samples[0].twelveTurnFloorMatches,turns===12?1:0);
    assert.equal(out.executionAllowed,false);
  }
});
test('late opening reconciliation is read only and never re-arms',async()=>{
  const tx='0x'+'1'.repeat(64),channel='0x'+'2'.repeat(64);
  const hit={tx,channel,block:131,success:true};
  for(const [delta,status] of [[{},'opening_seen'],[{matches:[]},'expired_without_match'],
    [{from:131},'unknown'],[{finalized:false},'unknown'],[{matches:[hit,hit]},'unknown'],
    [{matches:[{...hit,channel:tx}]},'unknown'],[{matches:[{...hit,tx:channel}]},'unknown'],
    [{matches:[{...hit,block:132}]},'unknown'],[null,'unknown']]){
    const out=await reconcileOpening({tx,channel,from:100,death:132,readFinalized:async({from})=>{
      if(from===100)return {from,through:129,finalized:true,matches:[]};
      if(!delta)throw Error('offline');
      return {from,through:131,finalized:true,matches:[hit],...delta};
    }});
    assert.deepEqual(out,{status,executionAllowed:false,retryAllowed:false});
  }
});
