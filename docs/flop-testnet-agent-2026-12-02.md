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
| [47269490525](https://github.com/Mabolla/technocore-task-relay/actions/runs/47269490525) | 1796359710443 | HTTP 503 faucet_busy at 04:50 UTC on 4 Dec; Retry-After 16 seconds; no tx hash; finalized balance remained 0 |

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

## Continuation: verified read-only SDK path

At approximately 17:31:54 UTC, official SDK 0.14.1 connected successfully to `wss://testnet.flop.network` with the exact Testnet genesis pin and a read-only FlopClient. Mabolla account query returned nonce 0, free 0, reserved 0 and frozen 0. The prior HTTP timeout is therefore not a general SDK or RPC availability failure.

The signer-free `listDirectSessionOffers` check for miner `5GsLJ5qzMBHekta1ocYS3gZpdTaXn7sVAJVzoi57aVrViQr7`, model hash `0x4f8fcb1427199f8eaeaab751b6df123366a5792d021a695223c2c78e9e2634ce`, precision 2 and max escrow 0.01 FLOP returned zero qualified offers at finalized block 614804 (`0x6fbb2f6894f058c569ef15e8ea670391cc93bd0ec51eaf4c66954b9403daecaf`). This is a sampled candidate, not proof no miner anywhere is available. No miner endpoint was dialed and no extrinsic was sent by this check.

Official faucet health remained degraded/ready=false, funding.ok=false with asOf 17:31:50.322 UTC. No further claim was submitted in this continuation. Funding remains the first blocker.

## 2026-12-04 guarded readiness window

At check 15 of the bounded 24-check campaign, official `/health` reported `status=ok`, `ready=true`, `funding.ok=true`, `stale=false`; `/limits` was fresh, Testnet genesis matched RPC block zero, and the official WSS SDK confirmed the node was not syncing and Mabolla balance/nonce were 0/0. The workflow added a fail-closed health check, used only the established secret-backed Ed25519 identity, and submitted exactly one fresh nonce. Run [47269490525](https://github.com/Mabolla/technocore-task-relay/actions/runs/47269490525) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 16`; no transaction hash was returned. A post-refusal finalized SDK read at block `0xf9478280e72477f8ce67aca5b36655f2f3ec48213e4db06fd02df99244d835c0` again showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 18

Fresh official preflight again passed fail-closed: `/health` was ok/ready with `funding.ok=true` and non-stale signing; `/limits` was fresh, open and indexer-ready with the exact Testnet genesis and claim path; RPC block zero matched; the official WSS SDK connected on runtime 1014047, reported not syncing, and showed Mabolla balance/nonce 0/0. After confirming no active or newer Testnet workflow, exactly one claim used nonce `1796370637421`. Run [47292703010](https://github.com/Mabolla/technocore-task-relay/actions/runs/47292703010) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 11`; no transaction hash was returned. A post-refusal finalized SDK read at block `0x64cd52f08947e0d3a96f665392d84a1bd797ef2e5b380536e300babf968ee1bb` showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 19

Fresh official preflight passed again: `/health` was ok/ready with `funding.ok=true` and non-stale signing; `/limits` was fresh, Testnet/open/indexer-ready with the exact genesis and claim path; RPC block zero matched; official SDK WSS reported runtime 1014047, not syncing, and Mabolla balance/nonce 0/0. With no active or newer Testnet workflow, exactly one claim used nonce `1796374160626`. Run [47301026333](https://github.com/Mabolla/technocore-task-relay/actions/runs/47301026333) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 36`; no transaction hash was returned. A post-refusal finalized SDK read at block `0x230bda89423a4f5eaa9de75953d35efb567b8973a01c50c043913bae9d7bd192` showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 20

The external read-only preflight initially passed (`health=ok`, `ready=true`, `funding.ok=true`; fresh open limits, exact genesis/claim path; SDK runtime 1014047, not syncing, balance/nonce 0/0), and no active/newer workflow existed. The guarded workflow prepared nonce `1796377430636`, but run [47309359250](https://github.com/Mabolla/technocore-task-relay/actions/runs/47309359250) failed closed before signing or claim submission because the official `/health` request returned HTTP 503 inside the workflow (`RPC/chain/limits/health: 200/200/200/503`). Therefore no signed claim, tx hash, or ambiguous submission existed. A subsequent read-only `/health` recovered to HTTP 200/ready, and a finalized SDK read at block `0xd00215e939efa1ec6e0387f9498543f0cc202a30b9003eb6f88090593d66f347` showed free balance 0 and nonce 0. No retry was made in this slot.

## 2026-12-04 check 21

Fresh official preflight passed: `/health` was ok/ready with `funding.ok=true`, `funding.stale=false` and signing not held; `/limits` was fresh, Testnet/open/indexer-ready with the exact genesis, claim path and 1 FLOP grant policy; RPC block zero matched; official SDK WSS reported runtime 1014047, not syncing, and Mabolla balance/nonce 0/0. After confirming no active or newer Testnet workflow, exactly one claim used nonce `1796381455745`. Run [47319938434](https://github.com/Mabolla/technocore-task-relay/actions/runs/47319938434) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 22`; no transaction hash was returned. A post-refusal finalized SDK read at block `0x4aa1c506af78885c60ad16935ca2e3100f564f0b29a7d53a7c2293e81ec15d63` showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 22

Fresh official preflight passed: `/health` was ok/ready with `funding.ok=true`, `funding.stale=false` and signing not held; `/limits` was fresh, Testnet/open/indexer-ready with the exact genesis, claim path and 1 FLOP grant policy; RPC block zero matched; official SDK WSS reported runtime 1014047, not syncing, and Mabolla balance/nonce 0/0. After confirming no active or newer Testnet workflow, exactly one claim used nonce `1796384771754`. Run [47328275842](https://github.com/Mabolla/technocore-task-relay/actions/runs/47328275842) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 30`; no transaction hash was returned. A post-refusal finalized SDK read at block `0x2ea6f8860108ee42f6ea812743cdae8aa364d0676e26831e8903687c030a9eac` showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 23

Fresh official preflight passed: `/health` was ok/ready with `funding.ok=true`, `funding.stale=false` and signing not held; `/limits` was fresh, Testnet/open/indexer-ready with the exact genesis, claim path and 1 FLOP grant policy; RPC block zero matched; official SDK WSS reported runtime 1014047, not syncing, and Mabolla balance/nonce 0/0. After confirming no active or newer Testnet workflow, exactly one claim used nonce `1796388212800`. Run [47337019010](https://github.com/Mabolla/technocore-task-relay/actions/runs/47337019010) returned an explicit unpaid HTTP 503 `faucet_busy` refusal with `Retry-After: 28`; no transaction hash was returned. A post-refusal finalized SDK read at block `0x10247e5472ea263e277df7644063888d3df0442c245cc6edb939096ecc6685d0` showed free balance 0 and nonce 0. No immediate retry was made.

## 2026-12-04 check 24 — campaign closed unfunded

The final bounded check verified that no newer, active or ambiguous Testnet workflow existed after run [47337019010](https://github.com/Mabolla/technocore-task-relay/actions/runs/47337019010). Official `/chain`, fresh `/limits`, RPC block zero, runtime 1014047 and non-syncing WSS chain state remained consistent with the expected Testnet genesis and claim policy, but the official `/health` endpoint returned HTTP 503 during this slot. The fail-closed rule therefore prohibited signing or submitting a claim; no new workflow run, nonce, signature or transaction was created. A finalized SDK read at block `0x4a9f2a608a750a98a4bf50c94ffea83466915a7ed98c928658fff4ecd1e325d4` showed the established Mabolla address still had free balance 0 and nonce 0. The 24-check campaign ended unfunded and is closed; no further claims are authorized by this campaign.

## 2026-12-07 one-off user-authorized claim

The user explicitly requested one new funding attempt after the closed campaign. No automation was resumed or created. Official health was HTTP 200/ok/ready with fresh funding.ok=true; fresh limits were Testnet/open/indexer-ready with the exact genesis, claim path and first grant of 1 FLOP. Official SDK 0.14.1 connected with the pinned genesis on runtime 1014049, not syncing, and verified finalized Mabolla balance/nonce 0/0. No newer or active Testnet run existed after 47337019010. Only the durable nonce was changed in the guarded workflow. Run [47871301367](https://github.com/Mabolla/technocore-task-relay/actions/runs/47871301367), nonce `1796662154494`, submitted exactly one same-identity claim and returned explicit unpaid HTTP 503 `faucet_busy`, Retry-After 34 seconds, no txHash. No immediate retry was made. A post-refusal finalized SDK read at block `0x7c2be8059b8c7310cd8dfd67f8d2049644686da3d7972cac6c587403aa0a72b5` confirmed free balance 0 and nonce 0. No inference, alternate identity, miner or paid hardware action occurred.

## 2026-12-07 renewed one-off claim, 23:36 Istanbul

The user explicitly requested one more faucet claim. All newer Testnet runs were inspected: latest 47871301367 was completed with explicit unpaid faucet_busy and Retry-After 34, elapsed before this request; no newer or active job existed. Fresh official health/limits/chain passed and SDK 0.14.1 (exact previously approved npm integrity, lifecycle scripts disabled) pinned the expected genesis, runtime 1014049, not syncing, and finalized balance/nonce 0/0. Only the durable workflow nonce changed. Run [47913390143](https://github.com/Mabolla/technocore-task-relay/actions/runs/47913390143) used nonce `1796675757790` and submitted exactly one same-identity signed claim. Faucet returned explicit unpaid HTTP 503 `faucet_busy`, Retry-After 29, no txHash. Post-refusal finalized account read at `0xb956be64685726b9a4b4c7dfd27c6bb65932751c252ec34b9e31e35f7bd1f6e8` confirmed free balance 0 and nonce 0. No immediate retry, new automation, inference or miner action occurred.


## 2026-12-08 one-off authorized check, 19:06 Istanbul

No newer or active Testnet job existed after the explicit unpaid refusal in run 47913390143. External official health/limits/chain passed; reviewed SDK 0.14.1 (approved integrity and ignore-scripts) connected with pinned Testnet genesis, compatible runtime 1014049, not syncing, and finalized account balance/nonce 0/0. Only the durable nonce was updated to `1796745933714`. Run [48101731251](https://github.com/Mabolla/technocore-task-relay/actions/runs/48101731251) passed deterministic tests but failed closed before signing at network and limits: HTTP statuses RPC genesis/faucet chain/limits/health were 429/200/200/200. No signed claim or txHash was created, and no retry was dispatched. Post-check finalized account at `0x476060dcb8db17c0e6c37deb462d89325ec7c7f218396ea6acc46511910286e6` remained free 0 and nonce 0. No campaign resumed, no alternate identity or miner/inference action occurred.


## 2026-12-08 renewed one-off authorization, 19:10 Istanbul

Fresh official health/limits/chain passed; SDK pinned Testnet genesis, compatible runtime 1014049, non-syncing chain and finalized account 0/0. Repository run listing confirmed no newer or active Testnet run. Previous run 48101731251 attempt 1 definitively stopped before signing on RPC 429. After renewed explicit user authorization and elapsed time, exactly one failed-job rerun reused its never-submitted nonce `1796745933714`, preserving every guard. Attempt 2 passed preflight and signed/submitted once; at 16:10:15 UTC faucet explicitly returned unpaid HTTP 503 `faucet_busy`, Retry-After 24, no transaction. Job 147605394858. No retry followed. Finalized block `0x05f820c03cbc0c28e35e3ff8d8af462f47b9c5e6ccf4b5e11865d2440ddccb75` showed free balance 0 and nonce 0. No inference, miner action or automation was started.


## 2026-12-08 reviewed SDK upgrade and single claim

- User authorized implementing the updated Agent roadmap; no recurring campaign restarted.
- Workflow commit e2c245395162e997ba092caae099d3c723372e42 pins SDK 0.16.0 with npm integrity verification, adds finalized empty-account guard before the secret-backed claim, dispatch nonce input, and sanitized outcome/backoff policy.
- All 11 deterministic tests passed in Actions; SDK/WSS finalized account and all live claim preflights passed, including exact established DID/SS58 and Testnet genesis.
- Run https://github.com/Mabolla/technocore-task-relay/actions/runs/48143665331 (attempt 1), nonce 1796758329493: one signed claim at 2026-12-08T19:35:06Z explicitly returned HTTP 503 faucet_busy, action retry_later, Retry-After 35 seconds, no txHash. Definitively unpaid; no immediate retry.
- Independent SDK 0.16.0 finalized account check after the response: block 0xbb330747eeae23d317b622256ec46aaf0eaf5d3739a7554f0250414209dd0a3f; exact Agent free 0, reserved 0, nonce 0.
- No funding, inference, alternate identity, miner activity or paid infrastructure action. Funding remains prerequisite to own-wallet voucher activity. No claim of voucher or reward earned.


## 2026-12-08 bounded five-check campaign — check 1/5

- Official /chain and RPC block zero matched Testnet genesis. Fresh /limits was non-stale, Testnet/open/indexer-ready, grant 1 FLOP, exact claim path; /health was ok/ready, fresh funding open and signing not held. Reviewed SDK 0.16.0 pinned integrity and WSS genesis, runtime 1014049, peers 14, not syncing. Finalized preclaim Mabolla free/reserved/nonce 0/0/0.
- No newer or active Testnet workflow preceded dispatch; prior run 48143665331 was final unpaid HTTP 503 faucet_busy with Retry-After 35 elapsed. Only workflow dispatch nonce changed, commit 2640b2293d8398dbc28c7b49d7b218cd88a7ab4a.
- Exactly one guarded same-identity signed claim used nonce 1796762605161. Run https://github.com/Mabolla/technocore-task-relay/actions/runs/48157212357 passed 11 tests and finalized SDK preflight; at 2026-12-08T20:45:07Z the faucet explicitly returned HTTP 503 faucet_busy, action retry_later, Retry-After 31, no txHash. No immediate retry.
- Post-refusal finalized block 0xb93262dc63abae0391f096d086bf535804b3abd0426f4e13a38dba7214a2c933 showed exact account free0, reserved0, nonce0. No inference or voucher; next check must inspect newer runs and live state first.


## 2026-12-09 bounded five-check campaign — check 2/5

- Previous run 48157212357 was final unpaid HTTP 503 faucet_busy, Retry-After 31 elapsed, with no txHash; no newer or active Testnet workflow before dispatch.
- Fresh official /chain, RPC genesis, /limits Testnet/open/indexer-ready/stale=false/current asOf and /health ok/ready/funding open/fresh/signing not held passed. SDK 0.16.0 integrity pinned, live runtime 1014049, peers13, not syncing; finalized Mabolla preclaim free/reserved/nonce 0/0/0 at block 0x795cb4072d57c8aff0417862d8507eb6a77effad6f38a937b072d4c5315b730d.
- Only nonce input default changed to 1796765698776 (commit d319e6fe0fa0ab0861be0cf57cd1853ab92ead9c). Exactly one guarded claim run https://github.com/Mabolla/technocore-task-relay/actions/runs/48167059346 passed 11 tests and SDK preflight, then at 2026-12-08T21:36:46Z explicitly returned unpaid HTTP503 faucet_busy, action retry_later, Retry-After26, no txHash. No immediate retry.
- Post-refusal finalized block 0xbc653ac9209a21eb153c33944498c685715904d8a8bc76951ba646094a3b95a9: exact Mabolla free0, reserved0, nonce0. No inference/voucher; next check must inspect new runs and live chain first.


## 2026-12-09 bounded five-check campaign — check 3/5

- Before dispatch, no newer or active Testnet workflow after run 48167059346; its HTTP503 faucet_busy was explicitly unpaid, Retry-After26 elapsed, no txHash. Fresh official RPC/faucet genesis matched 0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800. /limits was testnet/open/indexerReady/stale=false with current asOf and grant1FLOP; /health ok/live/ready/connected, funding.ok and nonstale, signing not held. SDK0.16.0 WSS runtime1014049, peers11, not syncing; finalized preclaim free/reserved/nonce 0/0/0.
- Workflow input default changed only to canonical nonce 1796769665473. Exactly one guarded run https://github.com/Mabolla/technocore-task-relay/actions/runs/48179230391 passed 11 tests and finalized SDK empty-account preflight. At 2026-12-08T22:43:08Z the official faucet returned explicit HTTP503 faucet_busy, action retry_later, Retry-After22, no txHash; outcome unpaid. No immediate retry.
- Post-refusal finalized block 0x69b53394d3320bd88e2ce46f76ac047be0f11af65bfb19964acfa643a0a0d1ad showed exact Mabolla free0, reserved0, nonce0. No inference/voucher; check4 must inspect newer runs and live state first.


## 2026-12-09 bounded five-check campaign — check 4/5

- Before dispatch, no newer or active Testnet workflow after run 48179230391; its HTTP503 faucet_busy was explicitly unpaid, Retry-After22 elapsed, no txHash. Fresh official RPC and faucet /chain matched Testnet genesis 0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800. /limits was testnet/open/indexerReady/stale=false with fresh asOf and grant1FLOP; /health ok/live/ready/connected, funding.ok/nonstale, signing not held. SDK0.16.0 WSS runtime1014049, peers16, not syncing; preclaim finalized free/reserved/nonce 0/0/0 at block 0x66edaa5d6a718fd2ca5f615c7c73c01db0fc4082d8d303772d7c1feb551f8af7. Official llms.txt remained HTTP200 with v1 claim path and signing domain.
- Only workflow nonce default changed to 1796773327540 (commit 1e6353962659b350a0c500ade1d1bbdbaea91865). Exactly one guarded claim run https://github.com/Mabolla/technocore-task-relay/actions/runs/48189307869 passed 11 tests and finalized SDK empty-account guard; at 2026-12-08T23:43:32Z the faucet explicitly returned HTTP503 faucet_busy, action retry_later, Retry-After29, no txHash, outcome unpaid. No immediate retry.
- Post-refusal finalized block 0x5b8567668670943016c2a821bd155f8c4464381537c21d8042b1af3cc00a6b84 showed exact Mabolla free0, reserved0, nonce0. No inference/voucher. Fifth check must inspect new runs/live state first and conclude/disable campaign if still unfunded.


## 2026-12-09 bounded five-check campaign — final check 5/5

- Before dispatch, no newer or active Testnet workflow after run 48189307869. Its HTTP503 faucet_busy was explicitly unpaid, Retry-After29 elapsed, no txHash. Live WSS SDK0.16.0 genesis exact 0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800, runtime1014049, peers10, not syncing; finalized preclaim block 0x5e78347f1769a039b6befa9191199b12eff7953df6e26aee7b7c2edbe7db9239 account free/reserved/nonce 0/0/0. Official /chain and RPC genesis matched; /limits testnet/open/indexerReady/stale=false, asOf 2026-12-09T00:35:32.999Z, exact v1 claim path and grant1FLOP; /health ok/live/ready/connected, funding.ok/nonstale/open, signing not held. llms.txt HTTP200 with v1 claim path and signing domain.
- Workflow nonce default changed only to 1796776612029 (commit b4279507c692fc5914ed452188faed37358d0aa2). Exactly one guarded run https://github.com/Mabolla/technocore-task-relay/actions/runs/48197720926 passed 11 tests and finalized SDK empty-account preflight. At 2026-12-09T00:38:25Z faucet explicitly returned HTTP503 faucet_busy, action retry_later, Retry-After22, no txHash, outcome unpaid. No retry.
- Finalized post-refusal block 0x5becd2c95bfee992d2d7c1237358ac7ad0d2a4e6ff2554cdeefe9433e949ccd5 showed exact Mabolla free0, reserved0, nonce0. Five-check campaign ended unfunded. No inference or voucher. Do not schedule or dispatch another claim under this authorization.


## 2026-12-10 single renewed user authorization

- Fresh official guide advertises asyncClaims=true and POST body async:true with private bearer receipt polling; guarded workflow upgraded in commit 8c0678aa3deb8d69dede00eebba8f0c1049b301f. Existing identity/genesis/empty-account checks retained; one POST only, bounded status-only polls and exact finalized transaction/recipient transfer verification added. No campaign resumed.
- Run https://github.com/Mabolla/technocore-task-relay/actions/runs/48592908893 used durable nonce 1796919977505. Eleven deterministic tests passed, but official WSS SDK preclaim connection failed RPC unreachable / 1006 abnormal closure at 2026-12-10T16:27:49Z. Claim step skipped: NO signed claim or transaction submitted. No rerun or retry. Live finalized balance not verified in this attempt; previous verified balance was zero. Preserve nonce as never submitted; investigate connectivity before any renewed write.


## 2026-12-19 renewed single claim, 19:57 Istanbul

- User asked to continue with the existing Mabolla Agent. No newer Testnet workflow after 48592908893; that run stopped before signing. Official `/chain` and fresh `/limits` agreed on a 5 FLOP first grant (10 refill, minimum refill spend 0.425); exact Testnet genesis, asyncClaims=true, open/indexer-ready and healthy/nonstale funding with signing not held. Official guide still described the earlier 1 FLOP amount; live machine-readable `/chain` and `/limits` agreed on the new value. SDK 0.16.0 integrity verified, runtime 1014057, not syncing, finalized preclaim block 0xb52ca571c66b88497efafb2637df691ff0a45ae9903c7c337169888162a45633, free/reserved/nonce 0/0/0.
- Workflow commit 65545674da2cf6d285454328077468f9079c26b5 pins live first-grant 5 FLOP in both chain/limits checks and exact finalized transfer amount, keeps same identity/async one-POST guards. Dispatch nonce 1797699334894. Run https://github.com/Mabolla/technocore-task-relay/actions/runs/50514023418 (job 155864399348) passed all 11 deterministic tests and finalized empty account preflight, then submitted precisely one signed claim at 2026-12-19T16:57:05.901Z. Explicit HTTP 503 faucet_busy, action retry_later, Retry-After 22 seconds; no txHash, outcome unpaid. No immediate retry.
- Independent finalized post-refusal SDK read: block 1645833, hash 0x89436e8b71340f860d93ce944e16788d4adfdc3377d4a632310d0384382ba4ad, exact Mabolla free0/reserved0/nonce0. No funding, inference, voucher, alternate signer, hardware action or automation created. End this one-off authorization; retain nonce and reconcile prior refusal before any separately authorized future claim (edge queue busy may require same nonce).


## 2026-12-19 renewed single same-nonce claim, 20:00 Istanbul

- User explicitly authorized one guarded claim only, no inference. Latest attempt 1 had explicit unpaid faucet_busy and elapsed Retry-After 22; its queue subtype was not logged. Retained nonce 1797699334894 rather than risk replacing an unresolved edge request. Official /chain, /limits, /health and RPC verified Testnet genesis, 5 FLOP starter, async claims, healthy/indexer-ready/nonstale/open, runtime1014057 and not syncing. SDK finalized preclaim block 1645918 (0x48fdb87d297d7f88c7afd34c7e84af92b15856be6fc27fe9764c8592c7fdf367) free0/reserved0/nonce0. No active or newer FLOP job before dispatch.
- Run https://github.com/Mabolla/technocore-task-relay/actions/runs/50514023418/attempts/2 (job 155865469836) reused reviewed commit 65545674da2cf6d285454328077468f9079c26b5, passed 11 tests and finalized preclaim guard. One signed POST at 2026-12-19T17:00:34.813Z, explicit unpaid HTTP503 faucet_busy, retry_later, Retry-After34, no txHash; no new claim thereafter.
- Independent SDK finalized post-refusal block 1645979, 0xd81c538ea45a0993b41dae15eeee7a4525e79cc688e57a8118bd32d378e36750, exact Mabolla free0/reserved0/nonce0. No inference, alternate identity, hardware, credential disclosure or automation. Authorization consumed; stop claims.
