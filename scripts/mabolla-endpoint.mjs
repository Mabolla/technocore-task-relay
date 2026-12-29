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
  assert(offer.precision===2&&hex(offer.modelHash)==='f2a08aee12ffc0695999ece482a09fc85dd3d6abed479ea7445533f42cc4da21');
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
    assert(m.registryModel==='Qwen/Qwen3-4B'&&registryVersion&&m.registryVersion===registryVersion);
    assert(m.precision===2&&hex(m.modelHash)===hex(offer.modelHash)&&hex(m.measuredRoot)===hex(m.modelHash));
    assert(hex(m.decodePolicyHash)==='943f56ab781177a5a54784de4e1181a426f8dbcb232317b4e3738679235abdcc');
    return {proofVerified:true,executionAllowed:false};
  }};
}
