import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cooperativeRuntime} from './mabolla-cooperative.mjs';
const offer={offer:{feeProfile:1}};
test('no SDK recovery transaction reaches the chain',()=>{
  const rt=cooperativeRuntime({chain:new Proxy({},{get(){throw Error('unexpected access');}})});
  assert.deepEqual(Object.keys(rt.chain),['openChannelWithOffer']);
  for(const key of ['forceOpen','forceSettle','finalize','timeout','expireForceOpen','topUpEscrow'])
    assert.equal(rt.chain[key],undefined);
});
test('one offer, one cooperative close even across ambiguity',async()=>{
  let writes=0;
  const rt=cooperativeRuntime({chain:{openChannelWithOffer(){writes++;}},close(){writes++;return null;}});
  assert.throws(()=>rt.chain.openChannelWithOffer({offer:{feeProfile:1,forward:{}}}));
  rt.chain.openChannelWithOffer(offer);
  assert.throws(()=>rt.chain.openChannelWithOffer(offer));
  await assert.rejects(rt.close(),{code:'RECONCILIATION_UNKNOWN'});
  await assert.rejects(rt.close());
  assert.equal(writes,2);
});
