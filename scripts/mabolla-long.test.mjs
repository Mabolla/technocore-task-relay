import test from 'node:test';
import assert from 'node:assert/strict';
import {journalBoundOpening,matchRenewedOffer,openingBudget,onePurchase,runAdmittedSession} from './mabolla-long.mjs';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const escrow=2000000000000000000n;
const method='openChannelWithProfiledOffer';
function setup(delta={}){
  const offer={min_escrow:escrow,forward:null,nonce:8n,sla:{max_turns:12}};
  const args=[structuredClone(offer),null,null,null,null,escrow,null,'Standard',1];
  const calls=[];
  const g=onePurchase({offer,escrow,beforeOpen:async()=>calls.push('reserve'),
    submitter:{payer:wallet,waitsForFinality:true,async prepare(){
      calls.push('prepare');
      return {signer:wallet,accountNonce:0n,send:()=>calls.push('send')};
    }},...delta});
  const preview=()=>g.preview({amount:escrow,method,args});
  const prepare=()=>g.submitter.prepare('computeChannel',method,args);
  return {g,preview,prepare,args,calls};
}
test('one profiled opening at the inclusive limit; no resend',async()=>{
  const {g,preview,prepare,calls}=setup();
  preview();g.beforeSpend('open');
  const p=await prepare();
  p.send();assert.equal(g.sent(),true);
  assert.throws(()=>p.send());
  assert.throws(()=>g.beforeSpend('open'));
  assert.deepEqual(calls,['reserve','prepare','send']);
});
test('ceiling and preview fail before a reservation',()=>{
  const over=escrow+1n;
  assert.throws(()=>setup({escrow:over,offer:{min_escrow:over,forward:null,nonce:8n,sla:{max_turns:12}}}));
  const {g,args,calls}=setup();
  assert.throws(()=>g.preview({amount:escrow,method:'openChannel',args}));
  assert.deepEqual(calls,[]);
});
for(const name of ['openChannel','openChannelWithOffer','forceOpen','topUpEscrow','timeout','settle']){
  test('reject actual '+name+' after valid preview',async()=>{
    const {g,preview,prepare,args,calls}=setup();
    preview();g.beforeSpend('open');
    await assert.rejects(g.submitter.prepare('computeChannel',name,args));
    await assert.rejects(prepare());
    assert.deepEqual(calls,[]);
  });
}
test('no rollover, changed nonce, top-up or second preparation',async()=>{
  const a=setup();a.preview();assert.throws(()=>a.g.beforeSpend('topUp'));
  const b=setup();b.preview();b.g.beforeSpend('open');b.args[0].nonce++;
  await assert.rejects(b.prepare());assert.deepEqual(b.calls,[]);
  const c=setup();c.preview();c.g.beforeSpend('open');
  const first=c.prepare();await assert.rejects(c.prepare());await assert.rejects(first);
  assert.deepEqual(c.calls,['reserve']);
});
test('missing origin approval cannot even construct a submitter',async()=>{
  let touched=false;
  await assert.rejects(runAdmittedSession({selected:{offer:{}},miner:wallet,
    origin:'https://example.invalid'},{makeSubmitter(){touched=true;}}),/blocked/);
  assert.equal(touched,false);
});

test('public opening quote checks pending state, fee reserve and account floor',async()=>{
  const num=v=>({toBigInt:()=>v});
  const opts={miner:'miner',nonce:8n,channel:'0x'+'12'.repeat(32),expiry:21n,escrow,fees:5n,approvedTotal:escrow+5n};
  const run=({fee=5n,free=escrow+6n,pending=0n,active=0n,used=false,opened=false,height=20n,same=true}={})=>{
    const view={runtimeVersion:{specVersion:{eq:()=>same}},consts:{balances:{existentialDeposit:num(1n)}},
      query:{system:{account:()=>({nonce:num(0n),data:{free:num(free),reserved:num(0n),frozen:num(0n)}})},
        computeChannel:{activeReservationCount:()=>num(active),usedOfferNonces:()=>({isSome:used}),
          channels:()=>({isSome:opened})}}};
    const api={genesisHash:{toHex:()=>'0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800'},
      runtimeVersion:view.runtimeVersion,at:()=>view,rpc:{system:{accountNextIndex:()=>num(pending)},
        chain:{getFinalizedHead:()=>1,getHeader:()=>({number:num(height)})}}};
    return openingBudget(api,{paymentInfo:(who,options)=>{
      assert.equal(who,wallet);assert.deepEqual(options,{nonce:0,tip:0});return {partialFee:num(fee)};
    }},opts);
  };
  assert.equal((await run()).fee,5n);
  for(const bad of [{fee:0n},{fee:6n},{fee:1n,free:escrow+5n},{pending:1n},{active:1n},
    {used:true},{opened:true},{height:21n},{same:false}])await assert.rejects(run(bad));
});

test('exact renewal only: no repricing, nonce substitution, duplicate or expired offer',()=>{
  const offer={miner:'fixture',nonce:8n,minEscrow:escrow,expiry:30n,maxTurns:12};
  const selected={offer};
  const page={indexerUrl:'https://mailbox.testnet.flop.network',finalizedHash:'0x'+'12'.repeat(32),
    finalizedBlock:29n,offers:[structuredClone(selected)]};
  matchRenewedOffer(page,selected);
  for(const patch of [{finalizedBlock:30n},{indexerUrl:'other'},{offers:[]},{offers:[selected,selected]}])
    assert.throws(()=>matchRenewedOffer({...page,...patch},selected));
  for(const delta of [{miner:'other'},{nonce:9n},{minEscrow:escrow-1n},{maxTurns:13}])
    assert.throws(()=>matchRenewedOffer({...page,offers:[{offer:{...offer,...delta}}]},selected));
});

test('SDK send requires one matching pending opening and finalized hash; never retries',async()=>{
  const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
  const channel='0x'+'12'.repeat(32),txHash='0x'+'34'.repeat(32),blockHash='0x'+'56'.repeat(32);
  const row={genesis,channel,txHash,signer:wallet,owner:wallet,kind:'open',status:'pending',
    accountNonce:'0',amount:String(escrow),eraBirth:'100',eraPeriod:'64'};
  for(const mode of ['ok','prior','missing','duplicate','status','amount','txHash','channel','eraBirth','uncertain','wrongResult','noBlock','saveError','wrongSaved','changed']){
    const entries=mode==='prior'?[row]:[];
    let sent=0;
    const sender={payer:wallet,waitsForFinality:true,prepare:async()=>({
      txHash,signer:wallet,accountNonce:0n,eraBirth:100n,eraPeriod:64n,send:async()=>{
        sent++;
        if(mode==='uncertain')throw Error('timeout');
        return {txHash:mode==='wrongResult'?channel:txHash,blockHash:mode==='noBlock'?undefined:blockHash,events:[]};
      }
    })};
    const bound=journalBoundOpening(sender,{owner:wallet,genesis,state:()=>({entries})},channel,escrow,async entry=>{
      if(mode==='saveError')throw Error('unknown');
      if(mode==='changed')entries[0].status='ambiguous';
      return mode==='wrongSaved'?channel:entry.txHash;
    });
    const prepare=()=>bound.prepare('computeChannel',method,{5:escrow});
    if(mode==='prior'){await assert.rejects(prepare());continue;}
    const p=await prepare();
    await assert.rejects(prepare());
    if(mode!=='missing')entries.push({...row,...(Object.hasOwn(row,mode)?{[mode]:'different'}:{})});
    if(mode==='duplicate')entries.push(row);
    if(mode==='ok')assert.equal((await p.send()).blockHash,blockHash);
    else await assert.rejects(p.send());
    await assert.rejects(p.send());
    assert.equal(sent,['ok','wrongResult','noBlock','uncertain'].includes(mode)?1:0);
  }
});

import {saveOpening} from './mabolla-github-lock.mjs';
test('opening checkpoint: creation, readback, reservation drift and minimal metadata',async()=>{
  const commit='1'.repeat(40),lock='2'.repeat(40),id='3'.repeat(40);
  const entry={txHash:'0x'+'ab'.repeat(32),accountNonce:'0',eraBirth:'44',eraPeriod:'64',extra:'omit'};
  for(const mode of ['ok','conflict','ref','object','drift']){
    let object,pointer,checks=0,writes=0;
    const exchange=async(path,body)=>{
      if(body)writes++;
      if(path==='tags'){
        assert.deepEqual(Object.keys(JSON.parse(body.message)),['lockId','txHash','accountNonce','eraBirth','eraPeriod']);
        return object={...body,sha:id,object:{type:'commit',sha:commit}};
      }
      if(path==='refs'){
        if(mode==='conflict')throw Error('exists');
        return pointer={ref:body.ref,object:{type:'tag',sha:id}};
      }
      if(path==='tags/'+id)return mode==='object'?{...object,message:'mismatch'}:object;
      assert.equal(path,'ref/tags/mabolla-testnet-first-opening-v1');
      return mode==='ref'?{}:pointer;
    };
    const attempt=saveOpening(exchange,async()=>{if(++checks===2 && mode==='drift')throw Error('lock');},commit,lock,entry);
    if(mode==='ok')assert.equal(await attempt,entry.txHash);
    else await assert.rejects(attempt);
    assert.equal(writes,2);
  }
});
