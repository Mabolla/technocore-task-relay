export function validateNonce(nonce) {
  if (typeof nonce !== 'string' || !/^[1-9][0-9]{0,18}$/.test(nonce)) throw Error('Invalid canonical nonce');
  return nonce;
}
export function claimEvidence(status, result, retryAfter) {
  const code = v => typeof v === 'string' && /^[a-z_]{1,64}$/.test(v) ? v : 'unreported';
  const txHash = /^0x[0-9a-f]{64}$/i.test(result?.txHash ?? '') ? result.txHash : null;
  const reason = code(result?.reason), action = code(result?.action);
  const outcome = txHash ? 'reconcile' : status === 503 && reason === 'faucet_busy' ? 'unpaid' : 'unknown';
  const delay = Number(result?.retryAfterSeconds);
  return {status, reason, action, txHash, outcome,
    retryAfterSeconds: Number.isFinite(delay) && delay > 0 ? delay : null,
    retryAfter: typeof retryAfter === 'string' && /^[0-9A-Za-z ,:-]{1,80}$/.test(retryAfter) ? retryAfter : null};
}
