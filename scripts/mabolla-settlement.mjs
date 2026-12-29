// Adapter for SDK 0.19.0. Only the SDK's verified-turn callback may supply
// evidence. This module does not verify signatures or authorize an opening.
import assert from 'node:assert/strict';
import {cooperativeRuntime} from './mabolla-cooperative.mjs';
import {auditClose} from './mabolla-close.mjs';
import {checkSampling} from './mabolla-catalog.mjs';

function hex(bytes){
  assert(bytes instanceof Uint8Array && bytes.length===32 && bytes.some(Boolean));
  return '0x'+Buffer.from(bytes).toString('hex');
}
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const model='0x5f64659375fbdf7870207a6d2839971ceee586bf79cb208f99723d0c2efdd099';
const policy='0xbe4ac82bdaf9b21c8d44a499e23b6de449724461329687af0dac3660b0d76a6b';

// Only for an admitted, pinned runtime. No key, SDK invocation or authorization here.
// SDK 0.19.0 passes maxFlop as the exact escrow, NOT as a total spending cap.
export function prepareOneTurn(runtime,plan,selected,reserve){
  const entry=plan.catalogEntry, f=entry?.['x-flop'];
  assert(entry?.id==='qwen/qwen4-35b-a3b-fp8' && checkSampling(entry) &&
    f.registry_model==='Qwen/Qwen4-35B-A3B-FP8' && f.registry_version==='1' && plan.registryVersion==='1' &&
    f.precision===2 && f.model_hash===model && f.decode_policy_hash===policy,
    'No matching fixed greedy profile; do not open');
  const {escrow,fees,minimum,free,miner}=plan;
  assert(typeof reserve==='function' && typeof runtime.openingQuote==='function');
  assert(typeof free==='bigint' && typeof minimum==='bigint' && minimum>0n);
  const pinned=structuredClone(selected), o=pinned.offer;
  assert(o.miner===miner && miner!==wallet && o.minEscrow===escrow && !o.forward);
  assert(o.feeProfile===1 && o.precision===2 && hex(o.modelHash)===model);
  assert(typeof o.nonce==='bigint' && o.nonce>=0n && o.nonce<2n**64n);
  assert(free>=minimum+escrow+fees);
  let phase='initial', first;
  function take(expected){
    const old=phase;
    phase='blocked';
    assert(old===expected);
  }
  function validate(method,args){
    assert(method==='openChannelWithProfiledOffer' && args.length===9);
    assert(args[0].miner===miner && args[0].nonce===o.nonce && args[0].min_escrow===escrow);
    assert(args[5]===escrow && args[7]==='Standard' && args[8]===1);
  }
  const adapter=oneTurnSettlement({...runtime,
    async resolveIdentity(){
      assert(typeof plan.finalizedView==='function');
      const {pinnedIdentity}=await import('./mabolla-registry.mjs');
      const {readCatalog}=await import('./mabolla-catalog.mjs');
      const entries=await readCatalog();
      return pinnedIdentity(await plan.finalizedView(),entries,miner);
    },
    async offers(){take('initial');phase='quote';return [structuredClone(pinned)];},
    async openingQuote(call){
      const second=phase==='reserved';
      take(second?'reserved':'quote');
      validate(...call);
      phase='quoting';
      const q=await runtime.openingQuote(call);
      take('quoting');
      validate(...call);
      assert(q.method===call[0] && q.escrow===escrow && q.free===free);
      assert(typeof q.fee==='bigint' && q.fee>0n && q.fee<=fees);
      assert(typeof q.required==='bigint' && q.required>=escrow+q.fee && q.required<=free);
      assert(typeof q.minimumMinerPaid==='bigint' && q.minimumMinerPaid>0n && q.minimumMinerPaid<=escrow);
      assert(typeof q.refundFee==='bigint' && q.refundFee>0n && q.refundFeeCovered===true);
      assert(free>=minimum+escrow+fees+q.refundFee);
      if(second)assert.deepEqual(q,first);
      else first=structuredClone(q);
      phase=second?'confirm':'lock';
      return q;
    },
    chain:{openChannelWithOffer(p){
      take('open');
      assert.deepEqual(structuredClone(p.offer),o);
      return runtime.chain.openChannelWithOffer(p);
    }}
  },plan);
  const chat=Object.freeze({version:'flop.chat-turn.v2',model:'qwen/qwen4-35b-a3b-fp8',
    messages:Object.freeze([Object.freeze({role:'user',content:'Return only the integer sum of 17 and 25.'})]),
    max_tokens:32});
  const options=Object.freeze({via:'offer',miner,model:chat.model,chat,maxTokens:chat.max_tokens,
    maxFlop:escrow,onVerified:adapter.onVerified,
    async beforeOpen(method,args){
      take('lock');
      validate(method,args);
      phase='reserving';
      await reserve(method,args);
      take('reserving');
      validate(method,args);
      phase='reserved';
    },
    onOpeningQuote(q){take('confirm');assert.deepEqual(q,first);phase='open';}
  });
  return Object.freeze({runtime:adapter.runtime,options,audit:adapter.audit});
}
export function oneTurnSettlement(runtime,{channel,miner,escrow,fees,approvedTotal,registryVersion,persist}){
  assert(typeof channel==='string' && /^0x[0-9a-f]{64}$/.test(channel) && BigInt(channel)>0n);
  assert(typeof miner==='string' && /^[1-9A-HJ-NP-Za-km-z]{48}$/.test(miner));
  assert(typeof registryVersion==='string' && registryVersion.length>0);
  assert([escrow,fees,approvedTotal].every(x=>typeof x==='bigint' && x>0n));
  assert(escrow+fees<=approvedTotal && typeof persist==='function');
  let stage='ready', record, tx, paid, burned;
  function enter(from,to){
    const old=stage;
    stage='blocked';
    assert(old===from);
    stage=to;
  }
  function receipt(turn){
    const m=turn.modelIdentity;
    assert(turn.turnIndex===0 && typeof turn.gN==='bigint' && turn.gN>0n);
    assert(m.registryModel==='Qwen/Qwen4-35B-A3B-FP8' && m.registryVersion===registryVersion);
    assert(m.precision===2 && hex(m.modelHash)===model && hex(m.measuredRoot)===model);
    assert(hex(m.decodePolicyHash)===policy && hex(turn.decodePolicyHash)===policy);
    return Object.freeze({channel,miner,model,root:hex(turn.runningRoot),
      outputHash:hex(turn.hOut),gn:String(turn.gN)});
  }
  function matches(claim){
    assert(hex(claim.channelId)===channel && hex(claim.finalRoot)===record.root);
    assert(claim.aggregateGn===BigInt(record.gn) && hex(claim.claimedMeasuredRoot)===model);
  }
  const guarded=cooperativeRuntime({
    ...runtime,
    chain:{async openChannelWithOffer(p){
      enter('ready','opening');
      assert(runtime.agentAddress===wallet && p.agent===wallet && hex(runtime.genesisHash)===genesis);
      assert(p.offer.miner===miner && miner!==wallet && p.escrow===escrow && p.offer.minEscrow===escrow);
      assert(hex(p.measuredRoot)===model && hex(p.decodePolicyHash)===policy);
      const opened=await runtime.chain.openChannelWithOffer(p);
      assert(hex(opened.channelId)===channel);
      enter('opening','opened');
      return opened;
    }},
    async close(claim,...rest){
      enter('recorded','closing');
      matches(claim);
      assert(claim.payable===escrow);
      const result=await runtime.close(claim,...rest);
      assert(result?.cooperative===true && hex(result.channelId)===channel);
      assert(result.aggregateGn===BigInt(record.gn));
      paid=result.minerPaid; burned=result.burned; tx=result.txHash;
      assert(typeof paid==='bigint' && paid>0n && typeof burned==='bigint' && burned>=0n && paid+burned===escrow);
      assert(typeof tx==='string' && /^0x[0-9a-f]{64}$/.test(tx) && BigInt(tx)>0n);
      enter('closing','reported');
      return result;
    }
  });
  return Object.freeze({runtime:guarded,
    async onVerified(turn,snapshot){
      enter('opened','saving');
      record=receipt(turn);
      matches(snapshot);
      // A trusted store must read back the exact nonsecret record before ACK.
      assert.deepEqual(await persist(record),record);
      enter('saving','recorded');
    },
    async audit(api,height){
      assert(stage==='reported');
      const evidence=await auditClose(api,{height,tx,channel,miner,escrow,fees,approvedTotal,gn:BigInt(record.gn)});
      assert(evidence.paid===String(paid) && evidence.burned===String(burned));
      return {receipt:record,settlement:evidence};
    }
  });
}
