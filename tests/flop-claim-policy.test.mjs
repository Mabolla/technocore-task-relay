import test from 'node:test';
import assert from 'node:assert/strict';
import {validateNonce,claimEvidence} from '../scripts/flop-claim-policy.mjs';
test('canonical nonce only',()=>{assert.equal(validateNonce('1796745933714'),'1796745933714');for(const n of ['01','0','-1','1e3','1.1','1\n',1,'12345678901234567890'])assert.throws(()=>validateNonce(n));});
test('explicit busy is unpaid and backoff retained',()=>assert.deepEqual(claimEvidence(503,{reason:'faucet_busy',action:'retry_later',retryAfterSeconds:24},'24'),{status:503,reason:'faucet_busy',action:'retry_later',retryAfterSeconds:24,retryAfter:'24',txHash:null,outcome:'unpaid'}));
test('success requires reconciliation not assumed finality',()=>assert.equal(claimEvidence(200,{txHash:'0x'+'a'.repeat(64)},null).outcome,'reconcile'));
test('missing response or unexpected refusal remains unknown',()=>{for(const [status,result] of [[200,{}],[503,{}],[403,{reason:'forbidden'}]])assert.equal(claimEvidence(status,result,null).outcome,'unknown');});
test('response cannot expose arbitrary data',()=>{const e=claimEvidence(500,{reason:'secret value',action:'secret value',signature:'secret'},'secret\nvalue');assert.equal(e.reason,'unreported');assert.equal(e.action,'unreported');assert.equal(e.retryAfter,null);assert.equal(JSON.stringify(e).includes('secret'),false);});
