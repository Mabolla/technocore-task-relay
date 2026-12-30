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
  assert(offer.precision===2&&hex(offer.modelHash)==='2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55');
  const challenge=randomBytes(32), started=Date.now();
  let consumed=false;
  return {validUntilMs:Math.min(started+15000,verified.issuedAtMs+300000),challenge:Buffer.from(challenge),check(proof,registryVersion){
    assert(!consumed);
    consumed=true;
    const now=Date.now();
    assert(now>=started&&now-started<=15000&&now-verified.issuedAtMs<=300000);
    const info=sdk.verifySessionInfoProof(proof,{...verified,challenge});
    assert(info);
    const m=info.modelIdentity;
    assert(m.registryModel==='Qwen/Qwen3-8B'&&registryVersion&&m.registryVersion===registryVersion);
    assert(m.precision===2&&hex(m.modelHash)===hex(offer.modelHash)&&hex(m.measuredRoot)===hex(m.modelHash));
    assert(hex(m.decodePolicyHash)==='e991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9');
    return {proofVerified:true,executionAllowed:false};
  }};
}
