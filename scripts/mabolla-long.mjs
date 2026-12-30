// SDK 0.19.0. No CLI, wallet access, automatic fallback or remote inputs.
// Only an admitted, pinned runtime and an existing durable journal may be injected.
// The journal must persist verified turns before ACK, not export raw SDK state.
import {isDeepStrictEqual} from 'node:util';
import {allowsProof} from './mabolla-registry.mjs';
import {guardedSessionSigner} from './mabolla-signer.mjs';
import {checkPinnedProof} from './mabolla-proof.mjs';
import {auditClose} from './mabolla-close.mjs';

const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const model='0x2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55';
const policy='0xe991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9';
const method='openChannelWithProfiledOffer';
export const maxEscrow=1150000000000000000n;
const hex=b=>b instanceof Uint8Array && b.length===32?'0x'+Buffer.from(b).toString('hex'):null;
function requireOk(ok){if(!ok)throw Error('Mabolla session blocked; reconcile without retry');}

// SDK can choose a bare opening after preview. Check the actual call before
// allowing the existing one-shot reservation and wallet signer to see it.
export function onePurchase({escrow,offer,beforeOpen,submitter}){
  requireOk(typeof escrow==='bigint' && escrow>0n && escrow<=maxEscrow &&
    offer.min_escrow===escrow && offer.sla.max_turns>=12 && offer.forward===null &&
    submitter.payer===wallet && submitter.waitsForFinality===true);
  const pinned=structuredClone(offer);
  let state='new';
  function transition(expected,next,valid){
    const previous=state;
    state='blocked';
    requireOk(previous===expected && valid);
    state=next;
  }
  const matches=(name,args)=>name===method && Array.isArray(args) && args.length===9 &&
    isDeepStrictEqual(structuredClone(args[0]),pinned) && args[5]===escrow &&
    args[7]==='Standard' && args[8]===1;
  return Object.freeze({
    preview(q){transition('new','quoted',q?.amount===escrow && matches(q.method,q.args));},
    beforeSpend(kind){transition('quoted','armed',kind==='open');},
    submitter:Object.freeze({payer:wallet,waitsForFinality:true,
      async prepare(pallet,name,args){
        transition('armed','checking',pallet==='computeChannel' && matches(name,args));
        const snapshot=structuredClone(args);
        await beforeOpen(name,args);
        transition('checking','preparing',isDeepStrictEqual(snapshot,structuredClone(args)));
        const prepared=await submitter.prepare(pallet,name,args);
        transition('preparing','prepared',prepared.signer===wallet && BigInt(prepared.accountNonce)===0n);
        return {...prepared,send(){
          transition('prepared','sent',true);
          return prepared.send();
        }};
      }
    }),
    sent:()=>state==='sent'
  });
}

export async function runAdmittedSession(plan,deps){
  const {miner,origin,fees,approvedTotal,selected,channel,modelIdentity}=plan;
  const {api,runtime,journal,LongSession}=deps;
  const row=structuredClone(selected),o=row.offer,escrow=o.minEscrow;
  requireOk(allowsProof(miner,origin) && miner!==wallet && miner===o.miner &&
    deps.env.GITHUB_REF==='refs/heads/main' && deps.env.GITHUB_RUN_ATTEMPT==='1' &&
    deps.env.GITHUB_SHA===deps.reviewedSha && api.genesisHash.toHex()===genesis &&
    hex(runtime.genesisHash)===genesis && journal.owner===wallet && journal.genesis===genesis);
  requireOk(o.feeProfile===1 && !o.forward && o.precision===2 && o.maxTurns>=12 &&
    hex(o.modelHash)===model && hex(modelIdentity.modelHash)===model &&
    hex(modelIdentity.measuredRoot)===model && hex(modelIdentity.decodePolicyHash)===policy &&
    modelIdentity.requestedSlug==='qwen/qwen3-8b' && modelIdentity.registryVersion==='1');
  requireOk(typeof fees==='bigint' && fees>0n && typeof approvedTotal==='bigint' &&
    typeof escrow==='bigint' && escrow>0n && escrow<=maxEscrow &&
    escrow+fees<=approvedTotal && plan.offer.min_escrow===escrow &&
    plan.offer.nonce===o.nonce && plan.offer.miner===miner &&
    hex(deps.channelIdV1(runtime.genesisHash,deps.decodeAddress(wallet),deps.decodeAddress(miner),o.nonce))===channel);
  const proof=await checkPinnedProof({sdk:deps.admission,ad:deps.ad,offer:o,
    decodeAddress:deps.decodeAddress,approvedOrigin:origin,registryVersion:modelIdentity.registryVersion});
  requireOk(proof.proofVerified===true);
  const guard=guardedSessionSigner({...plan,feeReserve:fees,minerSignature:row.minerSignature},deps);
  const purchase=onePurchase({escrow,offer:plan.offer,beforeOpen:guard.beforeOpen,
    submitter:deps.makeSubmitter(guard.signer)});
  const windowMs=o.maxDuration*runtime.blockMs;
  requireOk(windowMs>120000n && windowMs<=10800000n && windowMs%1000n===0n);
  const seconds=Number(windowMs/1000n);
  const session=await LongSession.open({
    api,miner,endpoint:origin,modelIdentity,journal,submitter:purchase.submitter,
    runtime:{...runtime,offers:async()=>[structuredClone(row)],requestOffer:undefined},
    beforeSpend:purchase.beforeSpend,windowSeconds:seconds,maxLockSeconds:seconds,
    maxTurns:12,turnTimeoutSeconds:120,worstCaseTurnGn:deps.worstCaseTurnGn,
    minChannelPlanck:escrow,maxChannelPlanck:escrow,budgetPlanck:escrow,topUpPlanck:'required'
  });
  let turns=0,gn=0n;
  try{
    for(let i=0;i<12;i++){
      const chat={version:'flop.chat-turn.v2',model:'qwen/qwen3-8b',max_tokens:32,
        messages:[{role:'user',content:'Return only the integer sum of '+(17+i)+' and 25.'}]};
      const quote=await session.previewTurn(chat);
      if(i===0)purchase.preview(quote);
      else if(quote!==null)break;
      const requestId=channel+':'+i;
      const r=await session.turn(chat,{requestId});
      requireOk(purchase.sent() && r.replayed===false && r.requestId===requestId &&
        r.channelId===channel && r.receipt.turnIndex===i && typeof r.receipt.gN==='bigint' &&
        r.receipt.gN>0n && hex(r.receipt.decodePolicyHash)===policy);
      requireOk(hex(r.receipt.runningRoot)!==null && hex(r.receipt.hOut)!==null &&
        hex(r.receipt.modelIdentity?.modelHash)===model &&
        journal.state().requests[requestId]?.status==='done');
      gn+=r.receipt.gN;
      turns++;
    }
  }finally{
    // No manual recovery transaction; SDK close alone does not prove payment.
    await session.close();
  }
  requireOk(turns>0 && purchase.sent());
  const {height,tx}=await deps.findFinalizedClose(channel);
  const settlement=await auditClose(api,{height,tx,channel,miner,escrow,fees,approvedTotal,gn});
  return {turns,settlement,voucherVerified:false};
}
