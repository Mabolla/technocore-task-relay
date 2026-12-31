// Authenticate an Agent voucher independently of the inference receipt and
// settlement. Only inspect the original finalized settlement extrinsic.
import assert from 'node:assert/strict';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const hash=x=>typeof x==='string' && /^0x[0-9a-f]{64}$/.test(x) && BigInt(x)>0n;
export async function auditAgentVoucher(api,settlement){
  const {height,block,tx,channel,miner}=settlement;
  assert(api.genesisHash.toHex()===genesis && Number.isSafeInteger(height) && height>0 &&
    [block,tx,channel].every(hash) && miner!==wallet);
  const chain=api.rpc.chain,head=await chain.getFinalizedHead();
  assert((await chain.getHeader(head)).number.toNumber()>=height);
  const atHash=await chain.getBlockHash(height);
  assert(atHash.toHex()===block);
  const [at,{block:body}]=await Promise.all([api.at(atHash),chain.getBlock(atHash)]);
  const indexes=body.extrinsics.map((e,i)=>e.hash.toHex()===tx?i:-1).filter(i=>i>=0);
  assert(indexes.length===1);
  const [index]=indexes,ex=body.extrinsics[index];
  assert(ex.isSigned && ex.signer.toString()===miner && ex.method.section==='computeChannel' && ex.method.method==='settle');
  const events=(await at.query.system.events()).filter(e=>e.phase.isApplyExtrinsic &&
    e.phase.asApplyExtrinsic.toNumber()===index).map(e=>e.event);
  const matches=events.filter(e=>e.section==='computeChannel'&&e.method==='Settled');
  assert(matches.length===1 && matches[0].data[0].toHex()===channel && matches[0].data[4].isTrue===true);
  assert(events.some(e=>e.section==='system'&&e.method==='ExtrinsicSuccess') &&
    !events.some(e=>e.section==='system'&&e.method==='ExtrinsicFailed'));
  const credits=events.filter(e=>e.section==='ledger'&&e.method==='Credited'&&e.data[1].toString()===wallet);
  const verified=[];
  for(const e of credits){
    const [instrument,beneficiary,units,replayKey]=e.data;
    const iid=instrument.toHex(),rid=replayKey.toHex(),amount=units.toBigInt();
    assert(beneficiary.toString()===wallet && hash(iid) && hash(rid) && amount>0n);
    const [definition,record]=await Promise.all([at.query.ledger.instruments(iid),at.query.ledger.credits(rid)]);
    assert(definition.isSome && record.isSome);
    const d=definition.unwrap(),c=record.unwrap(),earning=c.earning;
    assert(d.genesis.toHex()===genesis && earning.instrument.toHex()===iid &&
      earning.beneficiary.toString()===wallet && earning.units.toBigInt()===amount &&
      earning.leg.toString()===d.source.toString() && earning.event.chain.toHex()===genesis);
    if(d.source.toString()==='Agent')verified.push({instrument:iid,credit:rid,unitsRaw:String(amount)});
  }
  assert(verified.length===1,'Agent voucher not uniquely verified at settlement');
  return {verified:true,block,tx,channel,beneficiary:wallet,...verified[0]};
}
