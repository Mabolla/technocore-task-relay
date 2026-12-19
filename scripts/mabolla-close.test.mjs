import assert from 'node:assert/strict';
import {auditClose} from './mabolla-close.mjs';
const hash=x=>({toHex:()=>x}), num=x=>({toNumber:()=>x,toBigInt:()=>BigInt(x),toString:()=>String(x)});
const p={height:20,tx:'0x'+'a'.repeat(64),channel:'0x'+'b'.repeat(64),miner:'5'.repeat(48),approvedTotal:10n,escrow:9n,fees:1n,gn:3n};
const ex={hash:hash(p.tx),isSigned:true,signer:p.miner,method:{section:'computeChannel',method:'settle'}};
const phase={isApplyExtrinsic:true,asApplyExtrinsic:num(0)};
const data=[hash(p.channel),num(8),num(1),num(3),{isTrue:true}];
const events=[{phase,event:{section:'system',method:'ExtrinsicSuccess'}},{phase,event:{section:'computeChannel',method:'Settled',data}}];
const api={genesisHash:hash('0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800'),
 rpc:{chain:{getFinalizedHead:()=>hash(p.tx),getHeader:()=>({number:num(20)}),getBlockHash:()=>hash(p.tx),getBlock:()=>({block:{extrinsics:[ex]}})}},
 at:()=>({query:{system:{events:()=>events,account:()=>({data:{free:10,reserved:0},nonce:1})}}})};
assert.equal((await auditClose(api,p)).paid,'8');
for(const x of [{height:21},{tx:p.channel},{channel:p.tx},{miner:'6'.repeat(48)},{fees:10n**16n},{gn:2n},{escrow:8n},{fees:0n}])await assert.rejects(auditClose(api,{...p,...x}));
data[4].isTrue=false;
await assert.rejects(auditClose(api,p));
data[4].isTrue=true;
events[1].phase={...phase,asApplyExtrinsic:num(1)};
await assert.rejects(auditClose(api,p));
events[1].phase=phase;
events[0].event.method='ExtrinsicFailed';
await assert.rejects(auditClose(api,p));
console.log('12 settlement checks passed (synthetic only)');