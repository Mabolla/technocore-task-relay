import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditAgentVoucher} from './mabolla-voucher.mjs';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const h=n=>'0x'+n.repeat(64);
const codec=x=>({toHex:()=>x,toString:()=>String(x),toBigInt:()=>BigInt(x),toNumber:()=>Number(x)});
const some=x=>({isSome:true,unwrap:()=>x});
const miner='5GR1pQgDzNQdjuQ9u1xJg6twwaw9fRXAhXF4drhfXGP7wmih';
const settlement={height:100,block:h('a'),tx:h('b'),channel:h('c'),miner};
function fixture(mode){
  const event=(section,method,data=[],index=0)=>({event:{section,method,data},phase:{isApplyExtrinsic:true,asApplyExtrinsic:codec(index)}});
  const credit=event('ledger','Credited',[codec(h('d')),codec(mode==='recipient'?miner:wallet),codec(120),codec(h('e'))],mode==='phase'?1:0);
  const events=[event('computeChannel','Settled',[codec(h('c')),null,null,null,{isTrue:true}]),event('system','ExtrinsicSuccess')];
  if(mode!=='missing')events.push(credit);
  if(mode==='duplicate')events.push(credit);
  const def={genesis:codec(genesis),source:codec(mode==='source'?'MinerInferenceFee':'Agent')};
  const earning={instrument:codec(h('d')),beneficiary:codec(wallet),units:codec(mode==='units'?121:120),leg:def.source,
    event:{chain:codec(genesis)}};
  const api={genesisHash:codec(genesis),rpc:{chain:{
    getFinalizedHead:async()=>h('f'),getHeader:async()=>({number:codec(mode==='unfinalized'?99:100)}),
    getBlockHash:async()=>codec(h('a')),getBlock:async()=>({block:{extrinsics:[{hash:codec(h('b')),
      method:{section:'computeChannel',method:'settle'},isSigned:true,signer:codec(miner)}]}})
  }},at:async()=>({query:{system:{events:async()=>events},ledger:{
    instruments:async()=>some(def),credits:async()=>some({earning})
  }}})};
  return api;
}
test('voucher verified independently from exact finalized settlement and credit',async()=>{
  const x=await auditAgentVoucher(fixture('ok'),settlement);
  assert.equal(x.verified,true);
  assert.equal(x.unitsRaw,'120');
  assert.equal(x.beneficiary,wallet);
});
for(const mode of ['recipient','phase','missing','duplicate','source','units','unfinalized']){
  test('voucher audit refuses '+mode,async()=>assert.rejects(auditAgentVoucher(fixture(mode),settlement)));
}
