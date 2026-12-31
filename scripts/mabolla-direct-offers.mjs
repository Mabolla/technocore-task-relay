// SDK 0.20.0's listDirectSessionOffers requests lease=1. Discovery and
// reconciliation must remain non-reserving. Reuse the pinned SDK's parsers,
// signature verification and protocol types, not its lease-requesting transport.
import assert from 'node:assert/strict';
const root=new URL('../.sdk020/node_modules/@flop-labs/sdk/dist/compute-channel/',import.meta.url);
const mailbox='https://mailbox.testnet.flop.network';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const hex=b=>'0x'+Buffer.from(b).toString('hex');
const same=(a,b)=>Buffer.from(a).equals(Buffer.from(b));
export async function listUnleasedOffers({api,indexerUrl,miner,modelHash,precision,maxFlop},request=fetch){
  assert(indexerUrl===mailbox && api.genesisHash.toHex()===genesis);
  assert(modelHash instanceof Uint8Array && modelHash.length===32 && precision===2 &&
    typeof maxFlop==='bigint' && maxFlop>0n);
  const [{decodeAddress,encodeAddress},{ready,verify},{offerFromRow,cappedOfferText},
    {sessionOfferMessage,newSessionOfferFeeProfile}]=await Promise.all([
    import('../.sdk020/node_modules/@polkadot/util-crypto/index.js'),
    import(new URL('crypto.js',root)),import(new URL('offer-row.js',root)),
    import(new URL('offers.js',root))
  ]);
  await ready();
  const key=decodeAddress(miner);
  assert(encodeAddress(key,42)===miner);
  const head=await api.rpc.chain.getFinalizedHead();
  const [at,header]=await Promise.all([api.at(head),api.rpc.chain.getHeader(head)]);
  const block=BigInt(header.number.toString()), finalizedHash=head.toString();
  assert(/^0x[0-9a-f]{64}$/.test(finalizedHash) && block>0n);
  const feeProfile=await newSessionOfferFeeProfile(at);
  const maxTurns=Number(at.consts.computeChannel.maxSettlementTurns.toString());
  assert(Number.isSafeInteger(maxTurns) && maxTurns>0);
  const params=new URLSearchParams({miner,model:hex(modelHash),minExpiry:String(block+1n),limit:'100'});
  const response=await request(mailbox+'/api/session-offers?'+params,{
    method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)
  });
  assert(response.status===200 && !response.redirected && !response.headers.has('x-flop-offer-lease'));
  const body=await cappedOfferText(response,1024*1024);
  assert(typeof body==='string');
  const {data}=JSON.parse(body);
  assert(Array.isArray(data) && data.length<=100);
  const offers=[],nonces=new Set();
  for(const raw of data){
    let signed;
    try{
      signed=offerFromRow(raw);
      const {offer:o,minerSignature}=signed;
      if(o.forward || o.feeProfile!==feeProfile || !same(decodeAddress(o.miner),key) ||
        o.expiry<=block || o.maxTurns<1 || o.maxTurns>maxTurns || o.maxDuration<=0n ||
        o.minEscrow<=0n || o.minEscrow>maxFlop || !same(o.modelHash,modelHash) ||
        o.precision!==precision || !verify(key,sessionOfferMessage(api.genesisHash.toU8a(),o),minerSignature))continue;
    }catch{continue;}
    const nonce=String(signed.offer.nonce);
    // Duplicate authenticated nonces are ambiguous. Do not prefer either row.
    assert(!nonces.has(nonce));
    nonces.add(nonce);
    const used=await at.query.computeChannel.usedOfferNonces(miner,signed.offer.nonce);
    assert(used.isSome===true || used.isSome===false);
    if(!used.isSome)offers.push(signed);
  }
  return {indexerUrl,finalizedHash,finalizedBlock:block,offers};
}
