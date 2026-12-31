// SDK 0.20.0. No CLI, wallet access, automatic fallback or remote inputs.
// Only an admitted, pinned runtime and an existing durable journal may be injected.
// The journal must persist verified turns before ACK, not export raw SDK state.
import {isDeepStrictEqual} from 'node:util';
import {pinnedMinerFetch} from './mabolla-transport.mjs';
import {checkCandidate} from './mabolla-offers.mjs';
import {readCatalog} from './mabolla-catalog.mjs';
import {allowsProof,pinnedIdentity} from './mabolla-registry.mjs';
import {guardedSessionSigner} from './mabolla-signer.mjs';
import {checkPinnedProof} from './mabolla-proof.mjs';
import {auditFinalizedChannel} from './mabolla-close.mjs';
import {listUnleasedOffers} from './mabolla-direct-offers.mjs';
import {auditAgentVoucher} from './mabolla-voucher.mjs';

const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const model='0x2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55';
const policy='0xe991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9';
const method='openChannelWithProfiledOffer';
export const maxEscrow=2000000000000000000n;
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

// Query the exact profiled call with the public address only. Never sign or
// submit to estimate fees. Recheck after reservation; do not release on error.
export async function openingBudget(api,call,{miner,nonce,channel,expiry,escrow,fees,approvedTotal}){
  requireOk(api.genesisHash.toHex()===genesis && /^0x[0-9a-f]{64}$/.test(channel) &&
    [expiry,escrow,fees,approvedTotal].every(v=>typeof v==='bigint' && v>0n) &&
    escrow<=maxEscrow && escrow+fees<=approvedTotal);
  const head=await api.rpc.chain.getFinalizedHead();
  const view=await api.at(head);
  requireOk(view.runtimeVersion.specVersion.eq(api.runtimeVersion.specVersion));
  const [account,pending,active,header,info]=await Promise.all([
    checkCandidate(view,wallet,miner,nonce,Buffer.from(channel.slice(2),'hex')),
    api.rpc.system.accountNextIndex(wallet),view.query.computeChannel.activeReservationCount(wallet),
    api.rpc.chain.getHeader(head),call.paymentInfo(wallet,{nonce:0,tip:0})]);
  const height=header.number.toBigInt(),fee=info.partialFee.toBigInt();
  const minimum=view.consts.balances.existentialDeposit.toBigInt();
  const free=account.data.free.toBigInt();
  requireOk(pending.toBigInt()===0n && active.toBigInt()===0n && height>0n && height<expiry &&
    fee>0n && fee<=fees && minimum>0n && free>=escrow+fees+minimum &&
    view.runtimeVersion.specVersion.eq(api.runtimeVersion.specVersion));
  return {accountNonce:0n,height,free,minimum,reserved:0n,fee};
}

const mailbox='https://mailbox.testnet.flop.network';
export function matchRenewedOffer(page,selected){
  const o=selected.offer;
  requireOk(page.indexerUrl===mailbox && /^0x[0-9a-f]{64}$/.test(page.finalizedHash) &&
    typeof page.finalizedBlock==='bigint' && page.finalizedBlock>0n && page.finalizedBlock<o.expiry &&
    Array.isArray(page.offers) && page.offers.length<=100);
  const same=page.offers.filter(r=>r.offer.miner===o.miner && r.offer.nonce===o.nonce);
  requireOk(same.length===1 && isDeepStrictEqual(structuredClone(same[0]),selected));
}

async function renewTerms(api,row,identity){
  const {hasPendingCalibrationRecovery}=await import('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/capacity-reservation.js');
  const {miner,minEscrow}=row.offer;
  const [page,entries]=await Promise.all([listUnleasedOffers({api,indexerUrl:mailbox,miner,
    modelHash:Buffer.from(model.slice(2),'hex'),precision:2,maxFlop:minEscrow}),readCatalog()]);
  matchRenewedOffer(page,row);
  const view=await api.at(page.finalizedHash),cal=view.query.hwCalibration;
  const [hash,burst,pending,current]=await Promise.all([
    api.rpc.chain.getBlockHash(page.finalizedBlock.toString()),cal.benchmarkBurstCaps(miner),
    hasPendingCalibrationRecovery(cal,miner),pinnedIdentity(view,entries,miner)]);
  requireOk(hash.toHex()===page.finalizedHash && view.runtimeVersion.specVersion.eq(api.runtimeVersion.specVersion) &&
    pending===false && burst.isSome && isDeepStrictEqual(structuredClone(current),structuredClone(identity)));
  const accepted=burst.unwrap().acceptedAt.toBigInt();
  requireOk(accepted<=page.finalizedBlock);
  return {height:page.finalizedBlock,until:accepted+view.consts.hwCalibration.calibrationLeaseBlocks.toBigInt()};
}

const validHash=x=>typeof x==='string' && /^0x[0-9a-f]{64}$/.test(x) && BigInt(x)>0n;

// The SDK reserves after prepare and before send. Never expose its unrestricted
// submit() or submitTransaction() methods to the session.
export function journalBoundOpening(sender,journal,channel,escrow,persistOpening){
  requireOk(typeof persistOpening==='function');
  requireOk(sender.payer===wallet && sender.waitsForFinality===true &&
    journal.owner===wallet && journal.genesis===genesis && validHash(channel) &&
    typeof escrow==='bigint' && escrow>0n && escrow<=maxEscrow);
  let used=false;
  return Object.freeze({payer:wallet,waitsForFinality:true,async prepare(pallet,name,args){
    requireOk(!used);
    used=true;
    requireOk(pallet==='computeChannel' && name===method && args[5]===escrow &&
      journal.state().entries.length===0);
    const prepared=await sender.prepare(pallet,name,args);
    const {txHash,signer,accountNonce,eraBirth,eraPeriod}=prepared;
    requireOk(validHash(txHash) && signer===wallet && accountNonce===0n &&
      typeof eraBirth==='bigint' && eraBirth>0n && eraPeriod===64n);
    let attempted=false;
    return Object.freeze({txHash,signer,accountNonce,eraBirth,eraPeriod,async send(){
      requireOk(!attempted);
      attempted=true;
      const entries=journal.state().entries;
      requireOk(Array.isArray(entries) && entries.length===1);
      const e=entries[0];
      requireOk(e.kind==='open' && e.status==='pending' && e.owner===wallet &&
        e.signer===wallet && e.genesis===genesis && e.channel===channel &&
        e.amount===String(escrow) && e.txHash===txHash && e.accountNonce==='0' &&
        e.eraBirth===String(eraBirth) && e.eraPeriod===String(eraPeriod));
      const snapshot=structuredClone(e);
      const saved=await persistOpening({channel,amount:String(escrow),txHash,accountNonce:'0',
        eraBirth:String(eraBirth),eraPeriod:String(eraPeriod)});
      requireOk(saved===txHash && isDeepStrictEqual([snapshot],structuredClone(journal.state().entries)));
      const result=await prepared.send();
      requireOk(result.txHash===txHash && validHash(result.blockHash) && Array.isArray(result.events));
      return result;
    }});
  }});
}

export async function runAdmittedSession(plan,deps){
  const {miner,origin,fees,approvedTotal,selected,channel,modelIdentity}=plan;
  const {api,journal}=deps;
  const row=structuredClone(selected),o=row.offer,escrow=o.minEscrow;
  requireOk(allowsProof(miner,origin) && miner!==wallet && miner===o.miner &&
    deps.env.GITHUB_REF==='refs/heads/main' && deps.env.GITHUB_RUN_ATTEMPT==='1' &&
    deps.env.GITHUB_SHA===deps.reviewedSha && api.genesisHash.toHex()===genesis &&
    hex(api.genesisHash.toU8a())===genesis && journal.owner===wallet && journal.genesis===genesis);
  requireOk(o.feeProfile===1 && !o.forward && o.precision===2 && o.maxTurns>=12 &&
    hex(o.modelHash)===model && hex(modelIdentity.modelHash)===model &&
    hex(modelIdentity.measuredRoot)===model && hex(modelIdentity.decodePolicyHash)===policy &&
    modelIdentity.requestedSlug==='qwen/qwen3-8b' && modelIdentity.registryVersion==='1');
  requireOk(typeof fees==='bigint' && fees>0n && typeof approvedTotal==='bigint' &&
    typeof escrow==='bigint' && escrow>0n && escrow<=maxEscrow &&
    escrow+fees<=approvedTotal && plan.offer.min_escrow===escrow &&
    plan.offer.nonce===o.nonce && plan.offer.miner===miner &&
    hex(deps.channelIdV1(api.genesisHash.toU8a(),deps.decodeAddress(wallet),deps.decodeAddress(miner),o.nonce))===channel);
  const {FlopChainSubmitter,SPEND_ERA_PERIOD}=await import('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/flop-submitter.js');
  const {LongSession}=await import('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/long-session.js');
  const {toExtrinsicSessionOffer}=await import('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/offers.js');
  requireOk(SPEND_ERA_PERIOD===64n &&
    isDeepStrictEqual(structuredClone(plan.offer),structuredClone(toExtrinsicSessionOffer(o))));
  const ad=structuredClone(deps.ad);
  const challenge=previousIp=>checkPinnedProof({sdk:deps.admission,ad,offer:o,previousIp,
    decodeAddress:deps.decodeAddress,approvedOrigin:origin,registryVersion:modelIdentity.registryVersion});
  const proof=await challenge();
  requireOk(proof.proofVerified===true && proof.validUntilMs>Date.now());
  let call;
  const budget=()=>openingBudget(api,call,{miner,nonce:o.nonce,channel,expiry:o.expiry,escrow,fees,approvedTotal});
  async function revalidate(){
    const lease=await renewTerms(api,row,modelIdentity);
    const [quote,fresh]=await Promise.all([budget(),challenge(proof.ip)]);
    requireOk(quote.height>=lease.height && quote.height<lease.until &&
      fresh.proofVerified===true && fresh.ip===proof.ip && fresh.validUntilMs>Date.now());
    return [quote,fresh];
  }
  const guard=guardedSessionSigner({...plan,feeReserve:fees,minerSignature:row.minerSignature},{
    ...deps,refresh:async record=>{
      requireOk(record.channel===channel && record.miner===miner && record.offerNonce===String(o.nonce));
      const [state,[quote,fresh]]=await Promise.all([deps.refresh(record),revalidate()]);
      requireOk(fresh.proofVerified===true && fresh.ip===proof.ip && state.freshProof===true &&
        Number.isSafeInteger(state.proofValidUntilMs));
      const proofValidUntilMs=Math.min(state.proofValidUntilMs,fresh.validUntilMs);
      requireOk(proofValidUntilMs>Date.now());
      requireOk(state.accountNonce===quote.accountNonce && state.reserved===quote.reserved &&
        state.free===quote.free && state.minimum===quote.minimum && typeof state.height==='bigint' && state.height>0n && typeof state.fee==='bigint' && state.fee>0n && state.fee<=fees);
      return {...state,...quote,proofValidUntilMs,fee:quote.fee>state.fee?quote.fee:state.fee,
        height:state.height>quote.height?state.height:quote.height};
    }
  });
  const purchase=onePurchase({escrow,offer:plan.offer,async beforeOpen(name,args){
    requireOk(journal.state().entries.length===0);
    const frozen=structuredClone(args);
    call=api.tx.computeChannel.openChannelWithProfiledOffer(...frozen);
    const [,beforeLock]=await revalidate();
    requireOk(beforeLock.proofVerified===true && beforeLock.ip===proof.ip &&
      beforeLock.validUntilMs>Date.now() && isDeepStrictEqual(frozen,structuredClone(args)));
    await guard.beforeOpen(name,args);
  },
    submitter:journalBoundOpening(new FlopChainSubmitter(api,guard.signer,true),journal,channel,escrow,guard.persistOpening)});
  const {createLongSessionRuntime}=await import('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/long-session-chain.js');
  const liveRuntime=await createLongSessionRuntime({api,endpoint:origin,miner,
    expectedOfferEnclaveKey:o.enclaveKey,turnTimeoutSeconds:120,
    fetchImpl:pinnedMinerFetch(origin,proof.ip,o.enclaveKey)});
  requireOk(hex(liveRuntime.genesisHash)===genesis);
  const runtime=Object.freeze({...liveRuntime,offers:async()=>[structuredClone(row)],requestOffer:undefined,unconsented:null});
  const windowMs=o.maxDuration*runtime.blockMs;
  requireOk(windowMs>120000n && windowMs<=10800000n && windowMs%1000n===0n);
  const seconds=Number(windowMs/1000n);
  const session=await LongSession.open({
    api,miner,endpoint:origin,modelIdentity,journal,submitter:purchase.submitter,
    runtime,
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
  const settlement=await auditFinalizedChannel(api,{channel,miner,escrow,fees,approvedTotal,gn});
  // A finalized payment does not itself prove that the Agent voucher minted.
  let voucher;
  try{voucher=await auditAgentVoucher(api,settlement);}
  catch{voucher={verified:false,reason:'VOUCHER_RECONCILIATION_REQUIRED'};}
  return {turns,settlement,voucherVerified:voucher.verified,voucher};
}
