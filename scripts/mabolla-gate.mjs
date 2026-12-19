// SDK 0.16.0 beforeOpen gate. Not a signer or a substitute for a durable
// cross-run lock, verified ad, pinned transport, finalized chain and settlement checks.
import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';
const model = '263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const policy = '863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f';
function bytes(x,n) {
  assert(x instanceof Uint8Array && x.length === n && x.some(Boolean));
  return Buffer.from(x).toString('hex');
}
export function singleOfferGate({offer,minerSignature,approvedTotal,feeReserve,refreshAndReserve}) {
  // offer is the pinned SDK toExtrinsicSessionOffer output, not directory JSON.
  assert.equal(bytes(offer.model_hash,32),model);
  bytes(offer.enclave_key,32);
  assert.equal(offer.precision,2);
  assert.equal(offer.forward,null);
  assert(offer.capacity_hint > 0 && offer.sla.max_turns >= 1);
  assert(typeof offer.expiry === 'bigint' && typeof offer.nonce === 'bigint');
  const escrow = offer.min_escrow;
  assert([escrow,approvedTotal,feeReserve].every(v=>typeof v === 'bigint' && v>0n));
  assert(escrow+feeReserve <= approvedTotal);
  const pinned = structuredClone(offer);
  const signature = bytes(minerSignature,64);
  let spent = false;
  return async function beforeOpen(method,args) {
    assert(!spent);
    spent = true;
    const check = () => {
      assert.equal(method,'openChannelWithProfiledOffer');
      assert(Array.isArray(args) && args.length===9);
      const [row,sig,root,decode,key,amount,agentSig,kind,profile] = args;
      assert(isDeepStrictEqual(structuredClone(row),pinned));
      assert(bytes(sig,64)===signature && bytes(root,32)===model && bytes(decode,32)===policy);
      bytes(key,32);
      bytes(agentSig,64);
      assert(amount===escrow && kind==='Standard' && profile===1);
    };
    check();
    // Trusted adapter must atomically reserve the one-shot request before returning.
    // Never forward signer data or the signed payload to persistence.
    const r=await refreshAndReserve({miner:structuredClone(pinned.miner),nonce:pinned.nonce,escrow});
    check();
    assert(r.lockAcquired===true && r.noPriorSession===true && r.freshProof===true);
    assert(typeof r.height==='bigint' && r.height>0n && r.height<pinned.expiry);
    assert(typeof r.fee==='bigint' && r.fee>0n && r.fee<=feeReserve);
    assert(r.reserved===0n && typeof r.minimum==='bigint' && r.minimum>0n);
    assert(typeof r.free==='bigint' && r.free>=escrow+feeReserve+r.minimum);
  };
}
