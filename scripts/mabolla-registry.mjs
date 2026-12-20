// Called with api.at(finalizedHead), never a directory-supplied version.
import assert from 'node:assert/strict';
const hash='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const policy='0x863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f';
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
  assert(entry.status.toString()==='Verified' && text(entry.modelName)==='Qwen/Qwen3-1.7B');
  assert([...entry.supportedPrecisions].some(p=>p.toString()==='BF16'));
  assert(allowed.length===1 && allowed[0].toHex()===policy && root.unwrap().toHex()===hash);
  const version=text(entry.get?.('version')??entry.version);
  assert(/^[a-zA-Z0-9._+-]{1,128}$/.test(version));
  return version;
}
