// Pure verification; no network or signer. Call only with a finalized, SDK-verified offer.
// The caller must independently authorize the exact HTTPS origin and enforce public DNS/IP pinning.
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const genesis=Buffer.from('918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800','hex');
const hex=b=>Buffer.from(b).toString('hex');
export function bindEndpoint(sdk,ad,offer,decodeAddress,approvedOrigin){
  const verified=sdk.verifyMinerEndpointAd(ad,genesis);
  assert(verified && verified.endpoint===approvedOrigin);
  const url=new URL(approvedOrigin);
  assert(url.protocol==='https:' && url.origin===approvedOrigin && !url.port);
  const age=Date.now()-verified.issuedAtMs;
  assert(Number.isSafeInteger(age)&&age>=0&&age<=300000);
  assert(hex(verified.account)===hex(decodeAddress(offer.miner))&&hex(verified.enclaveKey)===hex(offer.enclaveKey));
  assert(offer.precision===2&&hex(offer.modelHash)==='263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087');
  const challenge=randomBytes(32), started=Date.now();
  let consumed=false;
  return {challenge:Buffer.from(challenge),check(proof,registryVersion){
    assert(!consumed);
    consumed=true;
    const now=Date.now();
    assert(now>=started&&now-started<=15000&&now-verified.issuedAtMs<=300000);
    const info=sdk.verifySessionInfoProof(proof,{...verified,challenge});
    assert(info);
    const m=info.modelIdentity;
    assert(m.registryModel==='Qwen/Qwen3-1.7B'&&registryVersion&&m.registryVersion===registryVersion);
    assert(m.precision===2&&hex(m.modelHash)===hex(offer.modelHash)&&hex(m.measuredRoot)===hex(m.modelHash));
    assert(hex(m.decodePolicyHash)==='863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f');
    return {proofVerified:true,executionAllowed:false};
  }};
}