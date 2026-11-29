# Staging v2 contracts on Stellar Testnet (28 Nov 2026)

Superseded on 29 Nov 2026. The app and `apps/web/public/kwanpass.staging.json` now point at the friendbot deployment recorded in the README. This page is the record of the 28 Nov contracts.

Deployed from branch `feat/v2-real-stack` (local, not pushed) with fresh identities created on the build box by `scripts/testnet-setup.sh`. Secret keys live only in `.stellar-cli/` on that box (gitignored). The canonical contracts in README.md are unchanged.

| Item | Id |
|---|---|
| KGHS asset | `KGHS:GA4ECCOKMPQUHLE7L45NV2L55J5GODKM7GBVTAMAN6ZFRMV3HVS5VDUH` |
| KGHS SAC | [`CB2U37M5T7XM2ORHBRX6ORBFXURVD7KLHW7QTPND2AVEEED5CODHNIOP`](https://stellar.expert/explorer/testnet/contract/CB2U37M5T7XM2ORHBRX6ORBFXURVD7KLHW7QTPND2AVEEED5CODHNIOP) |
| Settlement | [`CAMZM3IGT37DF2AWA2AEV6BBRPQOBD7WWUYP62KLTBIMW2Q2CFL4DBGB`](https://stellar.expert/explorer/testnet/contract/CAMZM3IGT37DF2AWA2AEV6BBRPQOBD7WWUYP62KLTBIMW2Q2CFL4DBGB) |
| FareEngine | [`CD4S42QGTDGPTTP7JPZMMRTFSTXIYGAWSK3FXUIAKVUXZWWBWT6O3675`](https://stellar.expert/explorer/testnet/contract/CD4S42QGTDGPTTP7JPZMMRTFSTXIYGAWSK3FXUIAKVUXZWWBWT6O3675) |
| TaxiTariff | [`CBJPZS3SJZLMZYQYRCRCT6E3UCBFUDFRHSXSL5WNFUKFCJJPBGFCR6TB`](https://stellar.expert/explorer/testnet/contract/CBJPZS3SJZLMZYQYRCRCT6E3UCBFUDFRHSXSL5WNFUKFCJJPBGFCR6TB) |
| Admin | `GARHBI3CBTU7DVIR4MBU7QQKN37SE7I2EERMIIG6S5ANE7AEDKD34AR4` |
| Pool | `GC7HVS3Z232DUTCZPBQYSUN5QDKN26OHWL42UNDZCRI5VTXNNBX7FW3L` |
| Validator 1 | `GBKSW7EO3S2XLFVEZ7NFS6UDSWZVBLKSFPZSH3UYGP5C3VDN6MANCPP5` |
| Commuter 1 (card 5001 owner) | `GDDJ4Z7RADRULTX2S4BQPAT7HQPKQ5UVNXW55CCCGI3FQQQFVNVCLKO3` |

## v2 functions exercised on Testnet

| Step | Result | Tx |
|---|---|---|
| `top_up_ref` card 5001, 50 KGHS, ref = sha256("paystack:T123456789") | `true` | `2519584442f11bfcd76156c4cd94270a8404c6e8316162d753111ccad666d015` |
| Same ref again (replayed webhook) | `false`, nothing moved, balance stays 50 | `0ec5ac96ef9ae570e6148a885268e1f30a2fb64c30ae61e9144c249fc7d3d334` |
| `bind_card` 5001 -> commuter1 | ok | `d6b0ae56e7aff80576885287d3efec7416f5c3853e1426411b17ceecdfed45e9` |
| `tap_seq` bus, seq 900001 | charged 5.00, status Ok | `6d5dc61d57fc38357fb0ada78344e97a56bacf3771fa7335b24c2a7e1625ae58` |
| Same seq again (lost response retry) | charged 0, status Duplicate | `ce3609a93fddcc38c3c27d8462db1262bba9366cb45c3d873ac73b94af3bbc21` |
| `tap_seq` train, seq 900002 | charged 4.00, discounted | `28e798c08b3d5a113819132cf1d8352e74d60a08f4a145f577c9a30724509d32` |
| `owner_block_card` signed by commuter1 | card blocked | `f3b1c62e1362121023b1532b5a925e543a4bdb44eb80ea6ec6cff4b1fa684cb8` |
| `tap_seq` on the blocked card | `Error(Contract, #3)` CardBlocked, not submitted | — |
| `owner_withdraw` 10 KGHS to commuter1 from the blocked card | card 31.00, wallet 10.00 KGHS | `19bcb9b07dbca976d3904f964b124695f326461e37f5d330b3ad100b5f1f76db` |
| `upload` + `upgrade` FareEngine (admin) | wasm `77fa5710972785722f002de6baf083534364df5a9aa1116afb41e554b341e32f` | `ca327d134361ff2b33c7229db65a8a2a470a9f0416c5eb19a61a8d9bf9ec1be1` |

Setup transactions: issue `8c95898a927903fac5fd46e0f5f8d9b4fd43c128cc39c05687caabbebcb69e7d`, SAC `adefe731c6ed8af64f7cf89bf5b0f28c85a66fc72b381c8992a6a51e45ca62c7`, Settlement `0100f25ca451a7193cc6cbc075e72731c4724e85c0a0261d9b088ab7198092c8`, FareEngine `67e7966645a308cfb68b91beb2a5c05e5148ef9f5b1206930f5bcf2bb32f6dfb`, TaxiTariff `0c03b6f98e38d65cbaaf1ebe7c7718d5a71eab64a407b442d5f6235567662cba`.
