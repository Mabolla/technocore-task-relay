// Only a trusted, reviewed adapter may supply the authenticated GitHub client.
// No retry, ref updates or deletions. No wallet key, payload or signature here.
import assert from 'node:assert/strict';
import {singleOfferGate} from './mabolla-gate.mjs';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const tag='mabolla-testnet-first-inference-v1';
const base='https://api.github.com/repos/Mabolla/technocore-task-relay/git/';
const hex40=x=>typeof x==='string' && /^[a-f0-9]{40}$/.test(x) && !/^0+$/.test(x);

// The annotated object stores recovery data. Only the create-only ref wins.
// post(url, body) must perform one redirect-free POST and return {status,data}.
export function reservedGate(plan,{post,env,refresh,decodeAddress,encodeAddress,channelIdV1}) {
  assert(env.GITHUB_REPOSITORY==='Mabolla/technocore-task-relay');
  assert(env.GITHUB_REF==='refs/heads/main' && env.GITHUB_EVENT_NAME==='workflow_dispatch');
  assert(env.GITHUB_RUN_ATTEMPT==='1' && /^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID));
  const sha=env.GITHUB_SHA, run=env.GITHUB_RUN_ID;
  assert(hex40(sha));
  async function create(path,body){
    let response;
    try { response=await post(base+path,body); }
    catch { throw Error('Reservation outcome unknown: reconcile fixed ref; do not retry'); }
    if(response?.status!==201) throw Error('Reservation not confirmed; stop and reconcile');
    return response.data;
  }
  return singleOfferGate({...plan,refreshAndReserve:async({miner,nonce,escrow})=>{
    assert(typeof miner==='string' && miner!==wallet && encodeAddress(decodeAddress(miner),42)===miner);
    assert(nonce>=0n && nonce<2n**64n);
    const id=channelIdV1(Buffer.from(genesis,'hex'),decodeAddress(wallet),decodeAddress(miner),nonce);
    assert(id instanceof Uint8Array && id.length===32 && id.some(Boolean));
    const record=Object.freeze({run,genesis,wallet,miner,offerNonce:String(nonce),
      escrowRaw:String(escrow),channel:'0x'+Buffer.from(id).toString('hex')});
    const message=JSON.stringify(record);
    const obj=await create('tags',{tag,message,object:sha,type:'commit'});
    assert(hex40(obj?.sha) && obj.tag===tag && obj.object?.sha===sha && obj.object.type==='commit');
    assert(obj.message?.trim()===message);
    const ref='refs/tags/'+tag;
    const result=await create('refs',{ref,sha:obj.sha});
    assert(result?.ref===ref && result.object?.type==='tag' && result.object.sha===obj.sha);
    // If any last check fails leave the reservation in place for manual reconciliation.
    const state=await refresh(record);
    assert(state?.channel===record.channel && state.wallet===wallet && state.genesis===genesis);
    return {...state,lockAcquired:true};
  }});
}
