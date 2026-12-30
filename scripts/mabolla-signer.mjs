// No environment reads, key export, dispatch, logging or generic/raw signing.
// Only inject loadKey from the reviewed protected Actions step (Ed25519 KeyObject).
import {createPublicKey,sign,verify} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {githubGate} from './mabolla-github-lock.mjs';
const address='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const did='did:key:z6MkfRm7VkjC52pff11L12dbFkChhVkiZqv5Wwd7VMo3fCsG';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
function check(ok){
  if(!ok) throw Error('Mabolla signing guard rejected request');
}
export function validatePayload(api,p,method,nonce){
  check(p.version===4 && p.address===address && p.genesisHash===genesis);
  check(api.genesisHash.toHex()===genesis && p.method===method && /^0x(?:[0-9a-f]{2}){3,}$/.test(method));
  check(typeof nonce==='bigint' && nonce>=0n && /^0x[0-9a-f]+$/.test(p.nonce) && BigInt(p.nonce)===nonce);
  check(/^0x0+$/.test(p.tip) && p.assetId===null && p.withSignedTransaction===false);
  check(p.mode===0 && p.metadataHash===null);
  check(p.specVersion===api.runtimeVersion.specVersion.toHex());
  check(p.transactionVersion===api.runtimeVersion.transactionVersion.toHex());
  check(isDeepStrictEqual(p.signedExtensions,api.registry.signedExtensions));
  check(/^0x[0-9a-f]{64}$/.test(p.blockHash) && p.blockHash!==genesis);
  check(/^0x[0-9a-f]{4}$/.test(p.era) && /^0x[0-9a-f]+$/.test(p.blockNumber));
}

export function guardedSessionSigner(plan,deps){
  const {api,loadKey,base58Decode,encodeAddress}=deps;
  const pub=Buffer.from(base58Decode(did.slice(9)));
  check(pub.length===34 && pub[0]===237 && pub[1]===1 && encodeAddress(pub.subarray(2),42)===address);
  let phase='initial', methodHex, nonce, validUntil;
  const reserve=githubGate(plan,{...deps,refresh:async record=>{
    const state=await deps.refresh(record);
    nonce=state.accountNonce;
    validUntil=state.proofValidUntilMs;
    return state;
  }});
  async function beforeOpen(method,args){
    check(phase==='initial');
    phase='checking';
    check(method==='openChannelWithProfiledOffer');
    const encode=()=>api.tx.computeChannel.openChannelWithProfiledOffer(...args).method.toHex();
    methodHex=encode();
    await reserve(method,args);
    check(phase==='checking' && methodHex===encode() && Number.isSafeInteger(validUntil) && validUntil>Date.now() && validUntil<=Date.now()+15000);
    phase='armed';
  }
  async function signPayload(input){
    const armed=phase==='armed';
    phase='spent';
    try{
      check(armed);
      const p=structuredClone(input);
      validatePayload(api,p,methodHex,nonce);
      const era=api.registry.createType('ExtrinsicEra',p.era);
      check(era.isMortalEra && era.asMortalEra.period.toNumber()<=256);
      const height=Number(BigInt(p.blockNumber));
      check(Number.isSafeInteger(height) && height>0 && era.asMortalEra.birth(height)===height);
      const chain=api.rpc.chain;
      const [hash,head,finalized]=await Promise.all([chain.getBlockHash(height),chain.getHeader(),chain.getFinalizedHead()]);
      const best=head.number.toNumber();
      check(hash.toHex()===p.blockHash && height<=best && best-height<=8 && best<era.asMortalEra.death(height));
      const at=await api.at(finalized);
      const a=await at.query.system.account(address);
      check(a.nonce.toBigInt()===nonce && a.data.reserved.toBigInt()===0n);
      check((await api.rpc.system.accountNextIndex(address)).toBigInt()===nonce);
      check(Date.now()<validUntil && isDeepStrictEqual(input,p));
      const payload=api.registry.createType('ExtrinsicPayload',p,{version:4});
      const key=loadKey();
      check(key.type==='private' && key.asymmetricKeyType==='ed25519');
      const pk=createPublicKey(key);
      check(Buffer.from(pk.export({format:'jwk'}).x,'base64url').equals(pub.subarray(2)));
      // Polkadot's codec selects the >256-byte digest rule and signature format.
      let used=false;
      const result=payload.sign({sign(data,{withType}){
        check(!used && withType===true && Date.now()<validUntil);
        used=true;
        const sig=sign(null,data,key);
        check(verify(null,data,pk,sig));
        return Buffer.concat([Buffer.of(0),sig]);
      }});
      check(used && /^0x00[0-9a-f]{128}$/.test(result.signature));
      phase='signed';
      return {id:1,signature:result.signature};
    }catch{throw Error('Signing stopped; reconcile reservation without retry');}
  }
  async function persistOpening(entry){
    check(phase==='signed' && Date.now()<validUntil);
    phase='recording';
    const txHash=await reserve.persistOpening(entry);
    check(phase==='recording' && Date.now()<validUntil);
    phase='recorded';
    return txHash;
  }
  return {beforeOpen,persistOpening,signer:{address,signer:{signPayload}}};
}
