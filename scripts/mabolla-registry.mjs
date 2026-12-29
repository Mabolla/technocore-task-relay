// Called with api.at(finalizedHead), never a directory-supplied version.
import assert from 'node:assert/strict';
const hash='0x5f64659375fbdf7870207a6d2839971ceee586bf79cb208f99723d0c2efdd099';
const policy='0xbe4ac82bdaf9b21c8d44a499e23b6de449724461329687af0dac3660b0d76a6b';
// Only a reviewed code change may add an independently authorized miner/origin pair.
const approved=Object.freeze([]);
export function allowsProof(miner,origin){
  return approved.some(entry=>entry.miner===miner && entry.origin===origin);
}
function text(field){
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(field.toU8a(true));
}
export async function finalizedRegistryVersion(view){
  const reg=view.query.modelRegistry;
  const [model,policies,root]=await Promise.all([
    reg.models(hash),reg.allowedDecodePolicies(hash),reg.measuredRoots(hash,'BF16')
  ]);
  assert(model.isSome && policies.isSome && root.isSome);
  const entry=model.unwrap(), allowed=policies.unwrap();
  assert(entry.status.toString()==='Verified' && text(entry.modelName)==='Qwen/Qwen4-35B-A3B-FP8');
  assert([...entry.supportedPrecisions].some(p=>p.toString()==='BF16'));
  const ids=Array.from(allowed,p=>p.toHex());
  assert(ids.every(h=>/^0x[0-9a-f]{64}$/.test(h)&&BigInt(h)>0n));
  assert(new Set(ids).size===ids.length && ids.includes(policy) && root.unwrap().toHex()===hash);
  const version=text(entry.get?.('version')??entry.version);
  assert(version==='1');
  return version;
}

import {checkSampling} from './mabolla-catalog.mjs';
export const target=Object.freeze({hash,policy,name:'Qwen/Qwen4-35B-A3B-FP8',slug:'qwen/qwen4-35b-a3b-fp8'});
export function pinnedEntry(entries){
  const rows=entries.filter(e=>e.id===target.slug || e['x-flop']?.model_hash===hash);
  assert(rows.length===1);
  const [entry]=rows, f=entry['x-flop'];
  assert(entry.id===target.slug && checkSampling(entry));
  assert(f.registry_model===target.name && f.backend_model_name===target.name && f.registry_version==='1');
  assert(f.registry_precision==='BF16' && f.precision===2 && f.model_hash===hash && f.decode_policy_hash===policy);
  return entry;
}
export async function pinnedIdentity(view,entries,miner){
  const {directModelFromCatalog}=await import('../.sdk019/node_modules/@flop-labs/sdk/dist/compute-channel/direct-catalog.js');
  await finalizedRegistryVersion(view);
  const entry=pinnedEntry(entries);
  const terms=directModelFromCatalog(entry,miner,Date.now());
  assert(terms.priceExpiresAt>Date.now() && terms.maxOutputTokens>=32);
  assert(terms.price.prompt.num>0n && terms.price.completion.num>0n);
  return {...terms.identity,measuredRoot:Buffer.from(hash.slice(2),'hex')};
}
