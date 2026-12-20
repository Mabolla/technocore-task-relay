// Adapter for SDK 0.16.0. Only the SDK's verified-turn callback may supply
// evidence. This module does not verify signatures or authorize an opening.
import assert from 'node:assert/strict';
import {cooperativeRuntime} from './mabolla-cooperative.mjs';
import {auditClose} from './mabolla-close.mjs';

function hex(bytes){
  assert(bytes instanceof Uint8Array && bytes.length===32 && bytes.some(Boolean));
  return '0x'+Buffer.from(bytes).toString('hex');
}
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const model='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const policy='0x863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f';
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
    assert(m.registryModel==='Qwen/Qwen3-1.7B' && m.registryVersion===registryVersion);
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
