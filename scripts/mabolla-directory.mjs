// Operator publication: flop-labs/network#3428, issuecomment-7591732294.
// A publication is a discovery hint, NOT authorization to dial a miner.
export const candidate=Object.freeze({
  miner:'5Gjy2TuHGNkojLggYFMcXVrZvWq8hx9qt2bQKYfW9MomYWgn',
  origin:'https://testnet.ecamliflop.fyi'
});
const directory='https://hayesfloptribe.com/api/miner-endpoints?limit=500&offset=0';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
function check(condition){if(!condition)throw Error('NO_VERIFIED_AD');}

// No redirects, wallet data, authentication, persistence or miner requests.
// Only the SDK can authenticate the ad. Never trust directory verification flags.
export async function operatorAd({admission,encodeAddress,request=fetch}){
  const response=await request(directory,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
  check(response.status===200 && !response.redirected);
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    check(size<=4194304);
    chunks.push(chunk);
  }
  const page=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
  check(page.ok===true && page.genesisHash===genesis && Array.isArray(page.data) &&
    page.data.length<=500 && page.pagination?.offset===0 && page.pagination.hasMore===false &&
    page.pagination.total===page.data.length);
  const rows=page.data.filter(x=>x.miner===candidate.miner);
  check(rows.length===1 && rows[0].endpoint===candidate.origin);
  const ad=rows[0].signedAd;
  check(ad && typeof ad==='object' && !Array.isArray(ad) && Buffer.byteLength(JSON.stringify(ad))<=4096);
  const signed=admission.verifyMinerEndpointAd(ad,Buffer.from(genesis.slice(2),'hex'));
  check(signed && signed.endpoint===candidate.origin && encodeAddress(signed.account,42)===candidate.miner);
  const age=Date.now()-signed.issuedAtMs;
  check(Number.isSafeInteger(signed.issuedAtMs) && age>=0 && age<300000);
  return ad;
}
