# Mabolla Testnet Agent — 2026-12-02

## Identity and network

- Existing Ed25519 DID: `did:key:z6MkfRm7VkjC52pff11L12dbFkChhVkiZqv5Wwd7VMo3fCsG`
- Corresponding SS58: `5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn`
- Testnet genesis verified live: `0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800`
- Live runtime: 1014042; peers 18, not syncing at initial preflight.
- Six deterministic identity/preflight tests passed. No new wallet or identity generated.
- Final public System.Account storage read returned null after the last refusal; no funded Testnet account verified. Historical 25 Devnet FLOP is separate.

## Authorized claim evidence

All requests used the existing GitHub secret only inside guarded Actions. No private key, bearer or signed claim URL was published.

| Run | Nonce | Outcome |
| --- | --- | --- |
| [46932972551](https://github.com/Mabolla/technocore-task-relay/actions/runs/46932972551) | 1796232024000 | HTTP 503 faucet_busy; no tx hash |
| [46933171921](https://github.com/Mabolla/technocore-task-relay/actions/runs/46933171921) | 1796232300000 | HTTP 503 faucet_busy; Retry-After 1 second; no tx hash |
| [46933390402](https://github.com/Mabolla/technocore-task-relay/actions/runs/46933390402) | 1796232426000 | HTTP 503 faucet_busy at 17:28:02 UTC; Retry-After 1 second; no tx hash |

Runs did not overlap. Later requests followed explicit unpaid refusals and elapsed backoff, with fresh network/limits checks. No inference or channel submission occurred.

## SDK and read-only discovery

The user explicitly approved temporary installation of official @flop-labs/sdk 0.14.1 with lifecycle scripts disabled. npm lock integrity matched registry metadata:

`sha512-wREMknMOqd1rDEfrRY8wh4CXxPBXRNycU7jNFR0igonYnZ5E8NW6w4mIiPenwvoDQWrN784djS9EIcLBlg5oLg==`

A bounded read-only SDK connection to the official HTTP RPC timed out after 20 seconds. Simpler HTTP JSON-RPC genesis, health, runtime and account reads worked. This is not proof that all RPC functionality is unavailable.

Official mailbox listing was readable. In the sampled 100 rows, cheap terms existed but venue metadata was null/unverified. No endpoint, current model/calibration, signed endpoint ad, live info-proof, unused offer nonce and settlement route combination was qualified for Mabolla. A third party's self-test was not accepted as verification.

## Current blocker and continuation

At 17:28:45 UTC, official faucet health reported degraded, ready=false, signer/indexer connected, funding.ok=false. Live limits alone saying open is insufficient evidence of a successful grant.

1. Check all newer runs and account/claim status before any write; preserve existing nonce records.
2. Wait for a healthy supported funding opportunity and honor server Retry-After. Do not busy-loop or rotate identities.
3. Confirm one grant transaction in a finalized Testnet block and record balance/nonce before escrow.
4. Verify the exact registry identity, signed offer and endpoint authorization, fresh ready proof, price, fees and receipt/settlement path; use offer-only, never automatic force-open fallback.
5. Complete exactly one bounded economical inference with the established Ed25519 identity; preserve recovery material securely before any submission, keep private session seeds out of public artifacts, and reconcile any ambiguous outcome before another write.
6. Record verified response, channel/miner, receipt, settlement, final balance and available voucher evidence. Do not claim completion without these.

No Vast start, SSH, miner sponsorship, gateway enrollment or alternate identity was used. Expired Devnet allowance must not be reenrolled. Devnet has no rewards or airdrop weight. The Testnet faucet says eligible independent settled spend earns Agent vouchers from block 448897, with future Mainnet rewards subject to separate terms; some older official pages still state unscored opening. No guaranteed reward is assumed.
