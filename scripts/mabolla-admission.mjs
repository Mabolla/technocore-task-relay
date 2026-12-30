import {candidate,operatorAd} from './mabolla-directory.mjs';
// No contact based on workflow input or a directory listing alone.
import {allowsProof,pinnedIdentity} from './mabolla-registry.mjs';
import {checkPinnedProof} from './mabolla-proof.mjs';
import {readFileSync} from 'node:fs';
import {bindEndpoint} from './mabolla-endpoint.mjs';
import {maxEscrow} from './mabolla-long.mjs';
import {checkCandidate} from './mabolla-offers.mjs';
const root=new URL('../.sdk019/',import.meta.url);
const genesis='918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const hash='2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55';
const indexerUrl='https://mailbox.testnet.flop.network';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
function requireOk(ok,code){if(!ok)throw new Error(code);}
async function main(){
  const lock=JSON.parse(readFileSync(new URL('package-lock.json',root)));
  const pkg=lock.packages['node_modules/@flop-labs/sdk'];
  requireOk(pkg.version==='0.19.0' && pkg.integrity==='sha512-n88TPcZDymlGVDYJj91eyDwV2EOb2Wj9/Y7dBw7kw0qckR7we+yOlByh83PijCl7dpuIcjAC+j5OidCUhco4rA==','PIN');
  const sdkFile=file=>import(new URL('node_modules/@flop-labs/sdk/dist/'+file+'.js',root));
  const sdk=await sdkFile('index');
  const admission=await sdkFile('miner-admission');
  const {decodeAddress,encodeAddress}=await import(new URL('node_modules/@polkadot/util-crypto/index.js',root));
  await sdk.computeChannel.ready();
  const ad=await operatorAd({admission,encodeAddress});
  const signed=admission.verifyMinerEndpointAd(ad,Buffer.from(genesis,'hex'));
  requireOk(signed && signed.endpoint===candidate.origin,'AD_MISMATCH');
  const age=Date.now()-signed.issuedAtMs;
  requireOk(age>=0 && age<300000,'STALE');
  const miner=encodeAddress(signed.account,42);
  requireOk(miner!==wallet && miner===candidate.miner,'AD_MISMATCH');
  const api=await sdk.connectFlopApi('wss://testnet.flop.network',undefined,
    {timeoutMs:20000,expectedGenesisHash:'0x'+genesis});
  try{
    const h=await api.rpc.chain.getFinalizedHead(),at=await api.at(h);
    const spec=at.runtimeVersion.specVersion.toNumber();
    requireOk(sdk.SUPPORTED_SPEC_VERSIONS.includes(spec) && api.runtimeVersion.specVersion.toNumber()===spec,'CHAIN');
    const health=await api.rpc.system.health();
    requireOk(health.isSyncing.isFalse && health.peers.toNumber()>0 &&
      (await api.rpc.chain.getBlockHash(0)).toHex()==='0x'+genesis,'CHAIN');
    const account=await at.query.system.account(wallet);
    const cap=account.data.free.toBigInt()-at.consts.balances.existentialDeposit.toBigInt();
    requireOk(account.data.reserved.toBigInt()===0n && cap>1n,'BALANCE');
    const listing=await sdk.listDirectSessionOffers({api,indexerUrl,miner,
      modelHash:Buffer.from(hash,'hex'),precision:2,maxFlop:cap-1n<maxEscrow?cap-1n:maxEscrow});
    const row=listing.offers.find(({offer:o})=>!o.forward && o.feeProfile===1 && o.capacityHint>0 &&
      o.maxTurns>=12 && o.minEscrow<=maxEscrow && o.minEscrow>0n && o.minEscrow<cap && Buffer.from(o.enclaveKey).equals(signed.enclaveKey));
    requireOk(row,'NO_OFFER');
    const {hasPendingCalibrationRecovery}=await sdkFile('compute-channel/capacity-reservation');
    const head=await api.rpc.chain.getFinalizedHead(),view=await api.at(head);
    requireOk(view.runtimeVersion.specVersion.toNumber()===spec &&
      api.runtimeVersion.specVersion.toNumber()===spec,'CHAIN');
    const height=(await api.rpc.chain.getHeader(head)).number.toBigInt();
    const {channelIdV1}=await sdkFile('compute-channel/transcript');
    const id=channelIdV1(Buffer.from(genesis,'hex'),decodeAddress(wallet),decodeAddress(miner),row.offer.nonce);
    const latest=await checkCandidate(view,wallet,miner,row.offer.nonce,id);
    requireOk(latest.data.free.toBigInt()===account.data.free.toBigInt() &&
      latest.nonce.toBigInt()===account.nonce.toBigInt() &&
      latest.data.free.toBigInt()>row.offer.minEscrow+view.consts.balances.existentialDeposit.toBigInt(),'BALANCE');
    const [pending,active]=await Promise.all([api.rpc.system.accountNextIndex(wallet),
      view.query.computeChannel.activeReservationCount(wallet)]);
    requireOk(pending.toBigInt()===0n && active.toBigInt()===0n,'RECONCILE');
    const calibration=view.query.hwCalibration;
    const burst=await calibration.benchmarkBurstCaps(miner);
    requireOk(burst.isSome && !await hasPendingCalibrationRecovery(calibration,miner) &&
      height<burst.unwrap().acceptedAt.toBigInt()+view.consts.hwCalibration.calibrationLeaseBlocks.toBigInt(),'CALIBRATION');
    requireOk(height<row.offer.expiry,'EXPIRED');
    const approvedOrigin=candidate.origin;
    const {readCatalog}=await import('./mabolla-catalog.mjs');
    const {registryVersion}=await pinnedIdentity(view,await readCatalog(),miner);
    requireOk(row.offer.miner===miner,'AD_MISMATCH');
    bindEndpoint(admission,ad,row.offer,decodeAddress,approvedOrigin);
    const permitted=allowsProof(miner,approvedOrigin);
    const proof=permitted ? await checkPinnedProof({sdk:admission,ad,offer:row.offer,
      decodeAddress,approvedOrigin,registryVersion}) : null;
    if(process.env.REQUIRE_APPROVED_PROOF==='1'){
      requireOk(permitted,'UNAPPROVED_ORIGIN');
      requireOk(proof?.proofVerified===true,'NO_PROOF');
    }
    console.log(JSON.stringify({miner,block:String(height),offerNonce:String(row.offer.nonce),
      minEscrowRaw:String(row.offer.minEscrow),adBound:true,registryVersion,
      originAuthorized:permitted,infoProof:proof?.proofVerified===true,executionAllowed:false}));
  }finally{await api.disconnect();}
}
main().catch(e=>{
  const known=['NO_VERIFIED_AD','UNAPPROVED_ORIGIN','NO_PROOF','RECONCILE','PIN','NO_AD','AD_MISMATCH','SELF','STALE','CHAIN','BALANCE','NO_OFFER','CALIBRATION','EXPIRED'];
  console.error('Admission blocked:',known.includes(e?.message)?e.message:'INVALID_OR_UNAVAILABLE');
  process.exitCode=1;
});
