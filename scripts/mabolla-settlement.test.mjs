import test from 'node:test';
import assert from 'node:assert/strict';
import {oneTurnSettlement,prepareOneTurn} from './mabolla-settlement.mjs';
const bytes=s=>Buffer.from(s,'hex');
const model=bytes('5f64659375fbdf7870207a6d2839971ceee586bf79cb208f99723d0c2efdd099');
const policy=bytes('be4ac82bdaf9b21c8d44a499e23b6de449724461329687af0dac3660b0d76a6b');
const genesisHash=bytes('918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800');
const agent='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const miner='5'.repeat(48),channelId=Buffer.alloc(32,1),finalRoot=Buffer.alloc(32,2);
for(const mode of ['ok','fee','drift','funds','coverage','payout','noQuote','bypass','lockError','wrongNonce','race']){
  test('pinned quote and reservation: '+mode,async()=>{
    const offer={miner,nonce:3n,minEscrow:9n,feeProfile:1,precision:2,modelHash:model};
    let opens=0,locks=0,quotes=0;
    const method='openChannelWithProfiledOffer';
    const args=[{miner,nonce:mode==='wrongNonce'?4n:3n,min_escrow:9n},null,null,null,null,9n,null,'Standard',1];
    const {runtime:rt,options:opt}=prepareOneTurn({
      agentAddress:agent,genesisHash,chain:{openChannelWithOffer(){opens++;return {channelId};}},
      openingQuote(){
        quotes++;
        return {method,escrow:9n,free:mode==='funds'?10n:20n,required:12n,
          fee:mode==='fee'?3n:mode==='drift'&&quotes===2?2n:1n,
          minimumMinerPaid:mode==='payout'?0n:8n,refundFee:2n,refundFeeCovered:mode!=='coverage'};
      }
    },{channel:'0x'+channelId.toString('hex'),miner,escrow:9n,fees:2n,approvedTotal:11n,
      free:20n,minimum:2n,registryVersion:'1',persist:async x=>x,
      catalogEntry:{id:'qwen/qwen4-35b-a3b-fp8',supported_parameters:['max_tokens'],'x-flop':{
        registry_model:'Qwen/Qwen4-35B-A3B-FP8',registry_version:'1',precision:2,
        model_hash:'0x'+model.toString('hex'),decode_policy_hash:'0x'+policy.toString('hex'),
        fixed_sampling:{temperature:0,top_p:1,top_k:0}}}},{offer},async()=>{
        locks++;
        if(mode==='lockError')throw Error('unknown lock');
      });
    assert.equal(opt.via,'offer');
    assert.equal(opt.maxFlop,9n);
    assert(!('temperature' in opt.chat) && !('seed' in opt.chat));
    const run=async()=>{
      await rt.offers();
      if(mode!=='noQuote')await rt.openingQuote([method,args]);
      if(mode==='race')await Promise.allSettled([opt.beforeOpen(method,args),opt.beforeOpen(method,args)]);
      else await opt.beforeOpen(method,args);
      const q=await rt.openingQuote([method,args]);
      if(mode!=='bypass')opt.onOpeningQuote(q);
      await rt.chain.openChannelWithOffer({agent,offer,escrow:9n,measuredRoot:model,decodePolicyHash:policy});
    };
    if(mode==='ok')await run();else await assert.rejects(run);
    assert.equal(opens,mode==='ok'?1:0);
    assert.equal(locks,['ok','drift','bypass','lockError','race'].includes(mode)?1:0);
    await assert.rejects(rt.offers());
  });
}
for(const mode of ['ok','wrongAgent','wrongOpen','wrongTurn','wrongVersion','lostRecord','duplicate',
  'wrongRoot','wrongEscrow','wrongTotal','notCooperative','wrongChannel','timeout']){
  test('one turn: '+mode,async()=>{
    let opens=0,closes=0;
    const adapter=oneTurnSettlement({agentAddress:agent,genesisHash,
      chain:{async openChannelWithOffer(){opens++;return {channelId:mode==='wrongOpen'?model:channelId};}},
      async close(){
        closes++;
        if(mode==='timeout')throw Error('timeout');
        return {channelId:mode==='wrongChannel'?model:channelId,minerPaid:8n,burned:1n,
          cooperative:mode!=='notCooperative',aggregateGn:mode==='wrongTotal'?4n:3n,txHash:'0x'+'a'.repeat(64)};
      }},{channel:'0x'+channelId.toString('hex'),miner,escrow:9n,fees:1n,approvedTotal:10n,registryVersion:'1',
      persist:async record=>{
        assert.deepEqual(Object.keys(record).sort(),['channel','gn','miner','model','outputHash','root']);
        return mode==='lostRecord'?null:structuredClone(record);
      }});
    const rt=adapter.runtime,open={agent:mode==='wrongAgent'?miner:agent,escrow:9n,measuredRoot:model,
      decodePolicyHash:policy,offer:{miner,feeProfile:1,minEscrow:9n}};
    const claim={channelId,finalRoot,aggregateGn:3n,payable:9n,claimedMeasuredRoot:model};
    const receipt={turnIndex:mode==='wrongTurn'?1:0,gN:3n,runningRoot:finalRoot,hOut:Buffer.alloc(32,3),
      decodePolicyHash:policy,modelIdentity:{registryModel:'Qwen/Qwen4-35B-A3B-FP8',registryVersion:mode==='wrongVersion'?'v2':'1',
        precision:2,modelHash:model,measuredRoot:model,decodePolicyHash:policy}};
    async function run(){
      await rt.chain.openChannelWithOffer(open);
      await adapter.onVerified(receipt,claim);
      if(mode==='duplicate')await adapter.onVerified(receipt,claim);
      await rt.close({...claim,finalRoot:mode==='wrongRoot'?model:finalRoot,payable:mode==='wrongEscrow'?8n:9n});
    }
    if(mode==='ok'){
      await run();
      const hash=s=>({toHex:()=>s});
      const num=x=>({toNumber:()=>x,toBigInt:()=>BigInt(x),toString:()=>String(x)});
      const tx=hash('0x'+'a'.repeat(64)),blockHash=hash('0x'+'f'.repeat(64));
      const data=[hash('0x'+channelId.toString('hex')),num(8),num(1),num(3),{isTrue:true}];
      const phase={isApplyExtrinsic:true,asApplyExtrinsic:num(0)};
      const events=[{phase,event:{section:'system',method:'ExtrinsicSuccess'}},
        {phase,event:{section:'computeChannel',method:'Settled',data}}];
      const ex={hash:tx,isSigned:true,signer:miner,method:{section:'computeChannel',method:'settle'}};
      const api={genesisHash:hash('0x'+genesisHash.toString('hex')),
        rpc:{chain:{getFinalizedHead:()=>blockHash,getHeader:()=>({number:num(20)}),
          getBlockHash:()=>blockHash,getBlock:()=>({block:{extrinsics:[ex]}})}},
        at:()=>({query:{system:{events:()=>events,account:()=>({data:{free:10,reserved:0},nonce:1})}}})};
      await assert.rejects(adapter.audit(api,21));
      data[1]=num(7);data[2]=num(2);
      await assert.rejects(adapter.audit(api,20));
      data[1]=num(8);data[2]=num(1);
      const evidence=await adapter.audit(api,20);
      assert.equal(evidence.settlement.channel,evidence.receipt.channel);
      assert.equal(evidence.settlement.block,blockHash.toHex());
    }else await assert.rejects(run());
    assert.throws(()=>rt.chain.openChannelWithOffer(open));
    await assert.rejects(rt.close(claim));
    assert.equal(opens,mode==='wrongAgent'?0:1);
    assert.equal(closes,['ok','wrongTotal','notCooperative','wrongChannel','timeout'].includes(mode)?1:0);
  });
}
