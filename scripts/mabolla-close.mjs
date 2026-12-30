// Read-only audit. Expected values must come from the pinned open and verified receipt totals.
// This checks settlement only; it cannot authorize a session or prove a voucher.
import assert from 'node:assert/strict';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
export async function auditClose(api,{height,tx,channel,miner,escrow,fees,gn,approvedTotal}){
  assert.equal(api.genesisHash.toHex(),genesis);
  for(const x of [tx,channel])assert(/^0x[0-9a-f]{64}$/.test(x)&&BigInt(x)>0n);
  assert(Number.isSafeInteger(height)&&height>0);
  assert([escrow,fees,gn].every(x=>typeof x==='bigint'&&x>0n));
  assert(typeof approvedTotal==='bigint'&&escrow+fees<=approvedTotal);
  assert(typeof miner==='string'&&miner.length===48&&miner!==wallet);
  const c=api.rpc.chain, head=await c.getFinalizedHead();
  assert((await c.getHeader(head)).number.toNumber()>=height);
  const hash=await c.getBlockHash(height), at=await api.at(hash);
  const {block}=await c.getBlock(hash);
  const index=block.extrinsics.findIndex(x=>x.hash.toHex()===tx);
  assert(index>=0);
  const ex=block.extrinsics[index];
  assert(ex.isSigned&&ex.signer.toString()===miner&&ex.method.section==='computeChannel'&&ex.method.method==='settle');
  const events=(await at.query.system.events()).filter(x=>x.phase.isApplyExtrinsic&&x.phase.asApplyExtrinsic.toNumber()===index).map(x=>x.event);
  const system=events.filter(e=>e.section==='system');
  assert(system.some(e=>e.method==='ExtrinsicSuccess')&&!system.some(e=>e.method==='ExtrinsicFailed'));
  const settled=events.filter(e=>e.section==='computeChannel'&&e.method==='Settled');
  assert.equal(settled.length,1);
  const [id,paid,burned,total,cooperative]=settled[0].data;
  assert(id.toHex()===channel&&cooperative.isTrue===true&&total.toBigInt()===gn);
  assert(paid.toBigInt()>0n&&burned.toBigInt()>=0n&&paid.toBigInt()+burned.toBigInt()===escrow);
  const a=await at.query.system.account(wallet);
  return {height,block:hash.toHex(),tx,channel,miner,paid:String(paid),burned:String(burned),
    freeRaw:String(a.data.free),reservedRaw:String(a.data.reserved),nonce:String(a.nonce)};
}

// SDK cooperative close does not return a trustworthy settlement hash.
// Resolve the exact channel at finality. No polling, transaction or fallback.
export async function auditFinalizedChannel(api,expected){
  assert.equal(api.genesisHash.toHex(),genesis);
  const {channel}=expected;
  assert(/^0x[0-9a-f]{64}$/.test(channel) && BigInt(channel)>0n);
  const chain=api.rpc.chain;
  const head=await chain.getFinalizedHead();
  const view=await api.at(head);
  const closed=await view.query.computeChannel.channelClosedAt(channel);
  assert(closed.isSome===true,'No finalized closure; reconcile original channel only');
  const height=closed.unwrap().toNumber();
  const finalHeight=(await chain.getHeader(head)).number.toNumber();
  assert(Number.isSafeInteger(height) && height>0 && height<=finalHeight);
  const hash=await chain.getBlockHash(height);
  const at=await api.at(hash);
  const events=await at.query.system.events();
  const matches=events.filter(({event})=>event.section==='computeChannel' &&
    event.method==='Settled' && event.data[0].toHex()===channel);
  assert.equal(matches.length,1);
  const {phase,event}=matches[0];
  assert(phase.isApplyExtrinsic===true && event.data[4].isTrue===true);
  const index=phase.asApplyExtrinsic.toNumber();
  const {block}=await chain.getBlock(hash);
  assert(Number.isSafeInteger(index) && index>=0 && index<block.extrinsics.length);
  assert.equal(block.header.hash.toHex(),hash.toHex());
  const tx=block.extrinsics[index].hash.toHex();
  const evidence=await auditClose(api,{...expected,height,tx});
  assert.equal(evidence.block,hash.toHex());
  return evidence;
}
