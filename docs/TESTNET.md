# Testnet record

The app and `packages/kwanpass-clients` point at the canonical deployment below. Earlier sections are previous runs. Their signing seeds were not kept, so they are not reused.

## Canonical deployment

Run on 2026-11-26 against Stellar Testnet (passphrase `Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org`). `scripts/testnet-setup.sh` exited 0. Signing seeds live outside git. `scripts/export-demo-env.sh <demo.env>` restores `.env`, `.env.testnet`, the public config, and the Stellar CLI identities.

KGHS is the classic asset `KGHS:GARWMRLABB2VQZFRG3NYC6QPDTKHSQ3K27PHBWMGNWCHIOPC5DE5GKEA` wrapped by its Stellar Asset Contract.

The KGHS SAC and the role accounts below are unchanged. Settlement, FareEngine, and TaxiTariff were deployed again after the bus/train split was stored as 9,000 / 0 / 100 / 150. Those contracts have no upgrade entry point, and each one stores the others' addresses, so all three moved together.

| Contract | Id | Explorer |
|---|---|---|
| KGHS SAC | `CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ` | https://stellar.expert/explorer/testnet/contract/CBCEJI4RG76P5ZOR77YMWD5LVNVH2N6VKV7IZNHB2VNYBFXXFOIJNQVJ |
| Settlement | `CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3` | https://stellar.expert/explorer/testnet/contract/CB27OP6W6GN2L55PGH3BUUKHP3XBXNR5Q6JAHJ5XTUQM236PMVYGWVF3 |
| FareEngine | `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW` | https://stellar.expert/explorer/testnet/contract/CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW |
| TaxiTariff | `CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2` | https://stellar.expert/explorer/testnet/contract/CDYQDFHXYSX5RJXE4OFBCEE6U4R6PPJSCQNO74DDDXKUHEDDUHCUH5N2 |

| Role | Account |
|---|---|
| Admin | `GCH6MJZ2GO4CAOAOY5LXPIYSVDMQMTNDYR66L26EJNGOUTBDD4WTQ7OP` |
| Issuer | `GARWMRLABB2VQZFRG3NYC6QPDTKHSQ3K27PHBWMGNWCHIOPC5DE5GKEA` |
| Pool | `GD4DBWJRSYOEYMJGYLQC6HED52Y3SPZ3A3XYXAICKG5P3RVNETXZGGQJ` |
| Validator | `GBSCZSHRCZ5B2VGJQWQ62RREHW66XGMRODX3NV7N3PUF5BUILEOTHMF5` |
| Operator | `GB442TJEI6M5XKQK2ZLBQMYAFU7W4N7IEY3Y3TRJGINNHU2UHMCP4LEC` |
| Driver | `GASCZFNOCRJMWJBQS7OJXXNYJOCS7F5NKBTK7ERYFNSQLQN2YQPTMEWQ` |
| Union | `GAMBFJ7M2D2DUYGHPBSSJV45MX7AX7JKXOAQKEFYT6D3DHLKJJNWRKII` |
| Platform | `GABR7UGHG4Q2RHD3C5UO2UNQC6SF5DHTYD6IK3TZIG3J6EHXRDSZFHUN` |

The transactions below deployed the KGHS asset and the first copy of the three contracts. The ids in force are the contract table above.

| Step | Hash |
|---|---|
| Issue KGHS to the pool | `bc0a6fbd65442ecb6ed64420ac8f5bcae67502d519e65de754cdfaac4fcb5404` |
| Deploy KGHS SAC | `185ed1fdb8cbd0a17551c23f8eb4717b5de062fab570674e2334d575e5ddb4d8` |
| Deploy Settlement | `f6c58eb8bfa29638880b268caa9115437166da7ea7a726cced2d984805e5896a` |
| Deploy FareEngine | `2ab33156f64e84d9765b2c80d5e88e1bd46c5e8982de568412ade287399987c2` |
| Deploy TaxiTariff | `e341d6ec2f77a1b4e20ba0fd851bc63d021f03397fac95087d9f2a9d6277ae29` |
| Link callers | `169978edf8ddba9a55efa09e1f0a0df1dbcd2c713eb2a738d54eb8194db2ed5e` |
| Set union | `be202d7b03cc27aa4ce262b267b1b336a9f9a01b2001becba31494118bdf91f9` |
| Link taxi tariff | `7ea197ced1207f2c17581c316fbac0074ef5a276554407b61da125dd13ad155f` |
| Bus/train split | `f9dcf51795539d91fe4f08c0eb3fb34fac41ad25536cd42cd9b5b7324b94f8fe` |
| Taxi split | `657ce7045ecc90f9546411dc1c276411dcc0e34ad4836ce7dc5b872023ad555d` |
| Taxi operator | `bdc6d98d1db6802eb2da5eeb05306b3f5d3e581ba5b0eef37169657bc5cbd5c7` |
| Register validator | `7944e083cfe10d48fbe71e37f78442af3acee34f0483cab2bbbb875d4b1f78a3` |
| Set tariff | `38fd48b022fedbc47449efe6bfc71233bb550b80f3b1bf9866ce20dbc8c60ce1` |

`scripts/demo-onchain.sh` repeats that path on these same contracts and adds a 40-row `tap_batch` plus a replay. It was not run from this checkout: `.env.testnet` and the Stellar CLI identities were not available, so there is no new hash list from that script yet. Run it where those identities exist and paste the printed hashes here.

These five transactions are on the canonical Testnet deployment. Open each one on Stellar Expert:

| Step | Hash | Explorer |
|---|---|---|
| Bus tap | `96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1` | https://stellar.expert/explorer/testnet/tx/96dcc874ba2edde7a3dae45f0b9c08fe96909cf8acdc5cd6060ccaca693a54c1 |
| Train tap with the transfer discount | `1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0` | https://stellar.expert/explorer/testnet/tx/1c0aafd902796a75ecb521bc875f8f74d7c21d1c978e98d5d6c63e0f099ae1b0 |
| 40-tap batch | `adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4` | https://stellar.expert/explorer/testnet/tx/adf63b788b5d37a5f30d0b6aa427d1fd8919a275fbe6917af689f477d514d9c4 |
| Replay, all duplicates | `4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3` | https://stellar.expert/explorer/testnet/tx/4af13b4ba468d03b34a570e6425fa1df2af3677c497697eada9bb9e056094ab3 |
| Taxi 21.60 KGHS, driver paid 21.06 | `1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5` | https://stellar.expert/explorer/testnet/tx/1b565c30fe15a16c421f8372bcde1bc21c8c7adc57f133f837d336929327f0a5 |

The canonical wasm is not source-verified on Stellar Expert (`validation.status` is `unverified` for FareEngine). Verification needs the account that deployed the contract to upload source whose wasm hash matches the on-chain wasm `ba988d7a3bc411bb00e8d2b2f568792a838edceacbbaf15f264121d5876f7e7c`.

`scripts/fund-demo-cards.sh` credited cards 1001–1010 with 200 KGHS (2,000,000,000 stroops) each.

`scripts/refill-demo-cards.sh` tops up cards 1001–1040 from the pool when those balances are empty. The default is 20 KGHS each, enough for a bus fare and a discounted train fare. It spends pool KGHS on Stellar Testnet and refuses to run unless `STELLAR_NETWORK` is `testnet`. Do not point it at a mainnet key or a funded production pool.

| Card | Top-up hash |
|---|---|
| 1001 | `baa2829746060d9f204338ec5507170e7772e88962d8b03118a7d7c5dd0e9539` |
| 1002 | `b72ffa831932a06687056dc90539167482768fd8cc8a1adb5064ceefefebefd2` |
| 1003 | `71b9eda4bad36bc4dc544d8ef51ba3f0d8c4be9239438ca794f16a6f6b5ca7cb` |
| 1004 | `dc15db87a750583b394d5b388ba60a22441f7990ac7a4fb59c050c065192debf` |
| 1005 | `bfb4fac5a0abaf055c7b0b428400ba34db60a5e71633e02ca75b500b6058091a` |
| 1006 | `fe641b161ac96ba1a752c7f0c29d483d96c24b169485b09dcd72a4f9050e213c` |
| 1007 | `a2a1b055d4cc24a682656e62ec19771c46ef39a822268270192029c0d63fc648` |
| 1008 | `834b4df05f2387179d98aa4a3bdf2b130e061ee45254d3944cbad8ba8b2c9592` |
| 1009 | `6cfe4ea8645bc7573c95e3e3bd9188d08d5837b67c268cc35790d6e7538cc055` |
| 1010 | `3bec17c6d12319dc21640b38b5ebebdf8fd56bf06a17056bf6e0a61720201187` |

## Wave 4 — sandbox top-up and cash-out

SEP-24 on `https://testanchor.stellar.org/sep24` enables SRT, USDC, and native XLM only. It does not custody KGHS, so the pitch path is the sandbox. `ANCHOR_SEP24_URL` stays empty. A licensed EMI would replace that page and call the same webhook. See `docs/DECISIONS.md`.

Card 1004 through `services/api`. Sandbox MoMo approval signed the webhook, `FareEngine::top_up` added 20 KGHS (balance 200 to 220), and three replays of that `payment_ref` left the balance unchanged. A webhook with a bad signature returned 401. A 3.2 km / 4 min taxi then a driver cash-out withdrew 21.06 KGHS. A bus tap then an operator cash-out withdrew 4.875 KGHS.

| Step | Hash |
|---|---|
| Sandbox top-up | `3a42e444b8084af8280c2386daf8e430cdbfc60724bf577c0791138e3c7ed78e` |
| Taxi pay_trip | `c0b175c2777e294d33e8d107c2fe327724521a924b3a68ff2d436938197461f8` |
| Driver cash-out withdraw | `d55110142dc611019c5e435d488fff66c7543100d96410d379656fb1b8738cbe` |
| Bus tap | `752cd9d230dd4c78aec230e1e6c9c5d1f2d59c404e77842e63a2ab998959cc34` |
| Operator cash-out withdraw | `41627bdf5359d408b0c63aad70863c2455bfe36a2f254ad46848155ca1ee2da3` |

Card 1005 in the browser. MoMo sandbox approval, balance refresh, then driver cash-out receipt.

| Step | Hash |
|---|---|
| Sandbox top-up | `c0cb428b46faf5a740266cf98e09c35f1b40701931223bb249b76c6972b21c24` |
| Driver cash-out withdraw | `a2bc722204b26d1660cdf675ce9edf590df3cd1ed67118b38387864d3740e20d` |

Wasm from this `stellar contract build`:

| Wasm | Bytes |
|---|---:|
| `fare_engine.wasm` | 14,256 |
| `settlement.wasm` | 8,474 |
| `taxi_tariff.wasm` | 8,091 |

Each is under the 128 KiB limit (131,072 bytes).

## Wave 5 — pitch rehearsal

`stellar contract build` produced `fare_engine.wasm` 14,256 bytes, `settlement.wasm` 8,474 bytes, and `taxi_tariff.wasm` 8,091 bytes. Each is under 128 KiB. Settlement was deployed again so a bus/train split of 9,000 / 0 / 100 / 150 is accepted and the unpaid share is paid to the operator. FareEngine and TaxiTariff were deployed again because they store the settlement address. The KGHS SAC did not move.

| Step | Hash |
|---|---|
| Deploy Settlement | `dc22f2f4051078ede129109d9c3a22bca6816bb09a48d21bbfa0a71308954f99` |
| Deploy FareEngine | `92d3a51fbce92406b94178f301f06cd80f9ba437b3655e148562bf0f6bc69f92` |
| Deploy TaxiTariff | `87c25fc170508d32e168fedaad1beedbe14a0ecadd4b181aa107d712cbaf6fee` |
| Link callers | `75e47cf6c9d8aa54955c06c03781c1ea3913673e57e6fb6a09603a5787980a67` |
| Set union | `584694f6d44350de493a42dcd56cb45e711a10c3d5448f44735b4ba09b33ee15` |
| Link taxi tariff | `7dd954156974ee43e3051b1b336a75df2379c675912240375fa12b15d93b0342` |
| Bus/train split 9000/0/100/150 | `77a029c9cfee859268dc610d9b0821554fa6437a28a65a448c75d8471e7df828` |
| Taxi split | `e17ed4abfc1c9e31bdb2d6d094f3c5da3b48450c44ff2215c467df4abcc7a5d9` |
| Taxi operator | `e3742970a5ce2e396461b6f7a17e020b19e2ff23440686ebc5bf8a186d61c7ca` |
| Register validator | `a4b45a278ef8fa52165adda1500f7c21d7361d8829ade73e71b5d84da7d56a16` |
| Set tariff | `6b73b63a4e061fc0b85c1cdaf871568b713d72a333e465477f69237b36453be1` |

Two fresh cards, each topped up 50 KGHS through the sandbox MoMo webhook, then a bus tap (5.00), a train tap (4.00 with the transfer discount, 11.00 cap left), a 3.2 km / 4 min taxi (21.60, driver 21.06), and a driver cash-out.

| Step | Card 9401 | Card 9402 |
|---|---|---|
| Top up | `3073a96b1897574113751b97c6d66368a52f8658e78122ad54463b8ae06a9177` | `aea84ffeb4bc5d72630b6ac550bc09d8892c09391696b3eb4d18f5d3d9e3ff98` |
| Bus tap | `6fc9a9fb9e83fc96b328f381dc4218d27ae8a5c7487e4f2d80036f0a44a81e1b` | `15ff379fff8889207d7b0cc81a3becaa98e99ad3586508bfd417c32b0a61f855` |
| Train tap | `cc6e29685204a7fd05a924f67404daac367da06552e4df535c015ea0a0280756` | `77eaff2d9b474a6ca226544b65c7f7cce4f68618addcc14171e0aacb1353c027` |
| Taxi pay_trip | `f7f32561cdc42c6214234f2511cec57188b6dad8938c14ad4d731acb1c19b84a` | `4555dc759e2c78a4bc9542146c45c6ecb745e55d9a029f77d4922c966146481d` |
| Driver cash-out | `674b22c2c9667977d9a45af1c49bcd6fae4aab0441ee5a5509469f7279657e3a` | `b76e5bbd817fa6d18f51618a84f94cba53e3670243ca73e059da3402e7155b78` |

Those two cards were charged on the previous contract ids. After the redeploy, `scripts/testnet-demo.sh` on card 1001 exited 0. Bus 50,000,000, train 40,000,000, taxi 106,000,000, card balance 804,000,000. Payout deltas: operator 87,750,000, driver 103,350,000, union 1,960,000, platform 2,940,000.

| Step | Hash |
|---|---|
| Top up | `73dc06b8640d350fb7d9b3633715b4d18ec71a64330e68f7d63d39e0721d5ed1` |
| Bus tap | `3c02e268289d6ff34bdd197cc4c0f2b4b021b345508906af2659ceb61628ddba` |
| Train tap | `7685386e95a5ce1968a38e5573b1e67153abd1aad821d497c2dd1921a1bb4bb7` |
| Taxi pay_trip | `cd8a18601e6714b8180677754363d067fa42a6add02c21bfb81c77f60a5bb883` |
| Driver withdraw | `b20f4b790a16e118dc5d18d209121dd387f0d29d31df9147553a62abf5621618` |
| Operator withdraw | `4ae41bef1b6fc67eae314d47e59fb2c1dd2c945d2aa32ab88de6ff018f66b07d` |
| Union withdraw | `ea715ee119692e8c196a05de5e9813853b28ef9c96ced2f20ee481181f8e9059` |
| Platform withdraw | `614b37daa2eb25482e542dbbd49170535ac2c549ede2b124fc6bb00b80654451` |

Card 9403 through the app on the new contracts. Top up 50, bus 5.00, train 4.00 with the discount, taxi 21.60 with driver credit 21.06, then cash-out.

| Step | Hash |
|---|---|
| Top up | `7d2639ed19ede3606c1acc19050ea138876e043c261ed36cc806bc6ffe655f98` |
| Bus tap | `0b38892c640adce8aa1010cbf989575a84e859f35ff5e4356cb79e3914b554cd` |
| Train tap | `798e731c86d8fd1c2ef1b773c597f8dc9e8667b92eaa9381275835df16bd3e6c` |
| Taxi pay_trip | `029d564513998b156f4ea9f0fe4682427bcaa915b32540784655f228a59366f8` |
| Driver cash-out | `a76851283b93511fc327f133475a7c76e441c64b6e39346bec11514fed4f77d7` |

Card 9404, the same path again: top up 50, bus 5.00, train 4.00 with the discount, taxi 21.60 with driver credit 21.06, then cash-out.

| Step | Hash |
|---|---|
| Top up | `e31fa9caf3f58f158f20573bd3a4a37e8c8c6bb4bdc44436bd76b090c49ddbe8` |
| Bus tap | `bb5e09de5f19e79d4eafbb5ea40d6a6f42f31cff80ada375276c8e8a584bfe23` |
| Train tap | `f98354bbaf72450fb5cfbe1483deec8ed580086be0fea951184fa111ed597fde` |
| Taxi pay_trip | `ae1691d77a42c3ab92055e4ea8e363b2a4e56de2d4d4138a4330447be1c2feeb` |
| Driver cash-out | `99b4ed2cccb4588913b91e016108a2a29ecd7554ee84dd2283b9cf5e8e8f1e1e` |

## Earlier runs

The first run on 2026-11-26 used Friendbot for every identity. `scripts/testnet-setup.sh` and `scripts/testnet-demo.sh` both exited 0.

KGHS is the classic asset `KGHS:GCKLJPN3YEK3KKEZSHERPXBS5Y54VOV3EL3CNSQM6JIMS3PF5QGGZPZS` wrapped by its Stellar Asset Contract.

## Contracts

| Contract | Id | Explorer |
|---|---|---|
| KGHS SAC | `CBZGDTCI4KJSNQDPIKTH55JVPVTXBZWWDXM4DVB55QNFA3K5F3ZQ46RH` | https://stellar.expert/explorer/testnet/contract/CBZGDTCI4KJSNQDPIKTH55JVPVTXBZWWDXM4DVB55QNFA3K5F3ZQ46RH |
| Settlement | `CB7X4KG7LLLTR6RV3GMXZIBHM65QQPIVW4E244D6P6Q5NJ7L34P55PHR` | https://stellar.expert/explorer/testnet/contract/CB7X4KG7LLLTR6RV3GMXZIBHM65QQPIVW4E244D6P6Q5NJ7L34P55PHR |
| FareEngine | `CA7YMLLUKDXVST3HU6P4VGZKXO7E27TTUKWYFSNEYBHATUL6HHHO3GJJ` | https://stellar.expert/explorer/testnet/contract/CA7YMLLUKDXVST3HU6P4VGZKXO7E27TTUKWYFSNEYBHATUL6HHHO3GJJ |
| TaxiTariff | `CBQ5XZD5QTCLHI4NUIAQEDOU6NIW4ZGDM2ZZYUBNDKZ5KUTIAVEOSNYN` | https://stellar.expert/explorer/testnet/contract/CBQ5XZD5QTCLHI4NUIAQEDOU6NIW4ZGDM2ZZYUBNDKZ5KUTIAVEOSNYN |

## Accounts

| Role | Account |
|---|---|
| Admin | `GAX2D4X5W4V5AHPUQELQ3S3B3J7XJDCD42XC4QIK3FIR2QGJMXOFFRUW` |
| Issuer | `GCKLJPN3YEK3KKEZSHERPXBS5Y54VOV3EL3CNSQM6JIMS3PF5QGGZPZS` |
| Pool | `GBS5SJIN725IXGMVC4CWHGQSO26EW33G2YYBJ76YHQJVNSCV3RDHVPOO` |
| Validator | `GA3DM6JVCRJKT4X3NPXBXK54364RIYWRMH6Z7FVOQMT55QGHNFXSAWC3` |
| Operator | `GCGTZMVKRLZVZR72542YCZOB6UBELXFIVBEFE2C5QMQIGN3YUIVLLBCD` |
| Driver | `GDHKKVAFPXNRGKC54IJUYBM72624KSYKXRGLEMTMQ5V4EWLPIAENEPM6` |
| Union | `GCRUFVLAWHSJFXNAFBTDV4B6EU56JKAE74LNA2MO5VL66RTURK5HBGVN` |
| Platform | `GDWRAERAGVTQ7UIJ5EMP4QKE7J5U6CLTEGLYQWPKBHHKH7SDPKMH76HI` |

## Setup transactions

| Step | Hash |
|---|---|
| Issue KGHS to the pool | `ff938bb6782f5d47864a286845bad79bab024480dcef7c11b4e5ca3c2389b890` |
| Deploy KGHS SAC | `53e7e879f345b89e8642da9427b72160813af0e28989796859373ef59b19c8a3` |
| Deploy Settlement | `a44e8704d7b7b55a2d82f75af2d787d6040a7658dec0ac5f8ccca3c6e9859252` |
| Deploy FareEngine | `79c3355ac3fd74e4d739888c70ca304468db6b4de4be7a23357f5a64aa7ba9cf` |
| Deploy TaxiTariff | `bf2d493de59611d3fe0025802b9fcc2b5e9a18986e987510a22fcb2df7d79e6e` |
| Link callers | `1c6e59397227de31e13a947b47562d666ff87c25f0c756bf5cd1b4cba638b3c5` |
| Set union | `d88a712f101e2b2ad85f5ffc910875fec441acf0b3769aa39d356bfe97484f35` |
| Link taxi tariff | `879f960271bc2a4549ec68a57f0fc2977920e025bebbba62d2269256f17b3337` |
| Bus/train split | `cef1dbaf0a6c7080ec75d3110498f3c7379a0b90783e0e8b55c611235f2d114f` |
| Taxi split | `0768a4b1420d20085033eb4cfef873dfa8ed52a7830afe702bce146d8ac759b7` |
| Taxi operator | `ff0b84fea4e65c19f97113133be9d153d45f5059f5ca90777556bd82bd81f3f3` |
| Register validator | `0ff2a705fe2bc75965e26ca324dabb2ff50547613764aefd1770ef0318081458` |
| Set tariff | `ed548af6a6b288f3e295df9ba9a206e8222f2ee2a526b9dcf634f5b45b101d0c` |

## Demo (card 1001)

Top up 1,000,000,000 stroops (100 GHS). Bus charged 50,000,000. Train charged 40,000,000 (half of 80,000,000). Taxi charged 106,000,000 for 200 metres and no waiting. Card balance afterwards: 804,000,000.

Pending before withdraw, and KGHS received after withdraw, in stroops:

| Payee | Amount |
|---|---:|
| Driver | 103,350,000 |
| Operator | 87,750,000 |
| Union | 1,960,000 |
| Platform | 2,940,000 |

Those four amounts sum to the 196,000,000 stroops charged.

| Step | Hash | Explorer |
|---|---|---|
| Top up | `5502a3d421aedf9aae8f745bcaf16e37c72187f480825e32d9ad5b90a4c1e742` | https://stellar.expert/explorer/testnet/tx/5502a3d421aedf9aae8f745bcaf16e37c72187f480825e32d9ad5b90a4c1e742 |
| Bus tap | `6919cb8383603f2f3d6671a980cf75492604052f7bde20abeb138515acee7b35` | https://stellar.expert/explorer/testnet/tx/6919cb8383603f2f3d6671a980cf75492604052f7bde20abeb138515acee7b35 |
| Train tap | `48dde9bc17a8b8f09eb7a7c0d0ac36b3ee6aa9f93395528050cb2df0f643d8be` | https://stellar.expert/explorer/testnet/tx/48dde9bc17a8b8f09eb7a7c0d0ac36b3ee6aa9f93395528050cb2df0f643d8be |
| Taxi pay_trip | `17470d1e7f3e4c7e94e454502d68d415c9333d521e60434129681bc0fd6a9dc2` | https://stellar.expert/explorer/testnet/tx/17470d1e7f3e4c7e94e454502d68d415c9333d521e60434129681bc0fd6a9dc2 |
| Driver withdraw | `701af4f0f5fc800d7861ecf57c85b3c0fa17d1ca0eb60a3cbd5a591d6d4d83a2` | https://stellar.expert/explorer/testnet/tx/701af4f0f5fc800d7861ecf57c85b3c0fa17d1ca0eb60a3cbd5a591d6d4d83a2 |
| Operator withdraw | `a395ec097b346bba536f70766e93cd20e375459db7c42fd51239796b3becee4a` | https://stellar.expert/explorer/testnet/tx/a395ec097b346bba536f70766e93cd20e375459db7c42fd51239796b3becee4a |
| Union withdraw | `59b0d5199664857913c51e18d887b836dc29390edca019288f6ca18acf90ad43` | https://stellar.expert/explorer/testnet/tx/59b0d5199664857913c51e18d887b836dc29390edca019288f6ca18acf90ad43 |
| Platform withdraw | `e1983f65b24cc7e60aecd7350b1bad5940584d6ed1c44e0371d023e28b06cd1d` | https://stellar.expert/explorer/testnet/tx/e1983f65b24cc7e60aecd7350b1bad5940584d6ed1c44e0371d023e28b06cd1d |

## Wasm sizes

`stellar contract build` (optimized):

| Wasm | Bytes |
|---|---:|
| `fare_engine.wasm` | 10,574 |
| `settlement.wasm` | 8,145 |
| `taxi_tariff.wasm` | 6,711 |

Each is under the 128 KiB limit (131,072 bytes).

## Wave 2 app deployment

The Wave 1 identity seeds were created on the deploy machine and were not stored in git. The web app uses a later `scripts/testnet-setup.sh` run, then a FareEngine redeploy after the daily cap was limited to bus and train. TaxiTariff was deployed again with the same wasm so it stores the new FareEngine address. Settlement, the KGHS SAC, and every identity stayed in place. Signing seeds did not change. They still live in `.env`, filled by `scripts/export-demo-env.sh`.

Public ids are in `apps/web/public/kwanpass.config.json`.

| Contract | Id |
|---|---|
| KGHS SAC | `CARIID2D64N4BSPESD5JTKBOU3M4YARJG26LAWCGH7JK5ELWH3MTVJMB` |
| Settlement | `CDX64UOZ3NOYNOBOQW2KSFRYVJSQY5I3OYQ6EE5KXZU52QNRG6RAL6OP` |
| FareEngine | `CDNER2MZN5OVHP3VCQ5DEW2HTTAAXQOUJOZVJXNDZTVQKHU2INTYAUXT` |
| TaxiTariff | `CCMUI5KKSMK4Z6W3XBMMEJEJ5FJHYYC2574X2TARXV32ZJ3SL3ATFY54` |

`fare_engine.wasm` after the cap change is 10,417 bytes. TaxiTariff and Settlement wasm sizes are unchanged.

| Role | Account |
|---|---|
| Admin | `GDXNC5ROH3C6SCG4KMHLACRMX4CSRDMEVVGIXLJJF3KQKWLOJR4XYUBZ` |
| Issuer | `GANBHFCM2TUMVIFCPAKG46ZXNYD3HQKTMHIPYQZUSTJLMKKFYG2PWTJS` |
| Pool | `GD3XS5URCBYFLHFU2WCEISTJV3FTDOXZPQ5BBJNKDUW5LPC45I7RUSGX` |
| Validator | `GBDCBMK5BECG7ZE2NA3O5N2WXPIDIKMPNBFOBQYWXZTQWGXSXWBYAVJY` |
| Operator | `GA4XPYQK35TB7DQAFE2NU7JEIQI3SIONO6KCPXDRAJ7M56MUKQNXFWTS` |
| Driver | `GB4ITFMVEPJERF4RXFHUADECDFV5OEM2PICR5S56TKSJD73JBYKCLQZU` |
| Union | `GBAM4OCI5QB7L2PRVBQRA6Q47GKROQBE6TJ42XARH3SHKG67AUBAPL4W` |
| Platform | `GDHOMDKK6XLG67NUYXQ5LU6ECZPZ3QDVJZEOMF4LBOIHLGGSNETF4XH6` |

Card 1003, driven through the web app after the cap change. Top up 50 GHS. Bus charged 5.00. Train charged 4.00 with the transfer discount, leaving 11.00 of the cap. The 3.2 km / 4 min taxi charged 21.60 in full and credited the driver 21.06. Card balance afterwards: 19.40 GHS.

| Step | Hash |
|---|---|
| Upload fare_engine wasm | `eea1e67ffe70c6ede4c0264e7723d65ff564c85c891ac7282a2407aab815cb83` |
| Deploy FareEngine | `f7db9f217d00d5eb43bc49b87bc779fca1848e368ae7531f1b36cdacc066fd52` |
| Deploy TaxiTariff | `f7982d1263a6bb6a16e4610d7bc7e0b69a169d496de545dbca86853d3c4bdd8e` |
| Top up | `67e2c47de598c9534f24645badf69ca9dc2a0c9632a931def140f54cb61a835a` |
| Bus tap | `759d5f1133668651f881ad40d3a9956ceffcdaae1eb91acefbdbf9697004ae61` |
| Train tap | `95835a9b3093ff75633f78b548cefe6f59845acec25e34a3c435624b4effceb0` |
| Taxi pay_trip | `773360bfb8c0119ad24ffa8709fe7cc5cf2266afcd28d6ed41332230889b9ac4` |
| Driver withdraw | `028181c42f365b865ecf940fef717d10aecdfc31feb825c9340961029fd092a2` |

## Wave 3 — tap_batch

This section is an older deployment. It is not the canonical contracts at the top of this file. The 40-row batch, the offline sync, and the replay below were submitted to FareEngine `CCNF3PYZWTZOLTD5XWISWND4AME62YTGY6S5H72KYHAL4OEKPXIHIZNE`, not to `CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW`. Do not treat those hashes as history of the live contracts.

Wave 2 signing seeds were not on this machine, so that run deployed a new KGHS SAC, Settlement, FareEngine, and TaxiTariff and linked them again. The fare rules, the split, and the role names were the same. The public config no longer points here.

| Contract | Id |
|---|---|
| KGHS SAC | `CBKQ4HCGQLLMVBSVPOYCOU4GYUUTYH52HS26B3UADIO2EJZB25555A62` |
| Settlement | `CCQ2UKI7GDFDRPD4GJHAAYZU3DAJCQRYS5XM7PJZYZULJAABZ4K7TEIR` |
| FareEngine | `CCNF3PYZWTZOLTD5XWISWND4AME62YTGY6S5H72KYHAL4OEKPXIHIZNE` |
| TaxiTariff | `CB6M2ZDF26YADSTBOUXR2VMHDON6CFW7JKXTDDI65WPXT6A2NN265VDC` |

| Role | Account |
|---|---|
| Admin | `GCPJ4MKADEESC5C22L3XCNGRQCZ5CMIPJT7POS4IHJJ6JGCJBCFFGM6N` |
| Issuer | `GBCJ6WOJH5H36TWOXNME6OJPKY5SWGHE2AZCSCDVZHVWUDXLFVE3KAHA` |
| Pool | `GDKU32OU5LUINX5V7VU3RULTMYDN5RFZYQMLLVK4XAYMB2RQ6S6G4U4R` |
| Validator | `GCNIN3ISQ5DNNMJFVE7UJNT2XCR57L4NA5Q52LCX2CZ52DSOYYG6D5UA` |
| Operator | `GC6G757NW2FZ5XBWRJSZ3P5EONCZ3ZCCY6VZTYATHC7GHV3RIPRDMQT5` |
| Driver | `GAXFOXVY4C5CQXG5GXHMOM4IJOFQERAX2O6CSSQU3TLJG7EABC6KK2FD` |
| Union | `GD6IPOI7X6ASNYPRIXBG3ICJLRLV6OFTYFEEPYDYZ7V2QYQ7CVJRBST4` |
| Platform | `GAST262MI7CV7WDNTLWJB7BR6HYM52LFNXQZGJZKVSNJA3C554M5JDML` |

| Step | Hash |
|---|---|
| Issue KGHS to the pool | `d2f7c8371d60b1e6c8b7dacbcf442c8d5fe3a275c456eace318c1338e894c25f` |
| Deploy KGHS SAC | `ab93887cb78b9fec907ee054b91db6b14dbbe848ebce57d81ecae5a2ba4f426c` |
| Deploy Settlement | `5958f03c321e0e6b098d696606c7332350ae61ab6e70e996983646d801ff67f5` |
| Deploy FareEngine | `94dbc3ceae9f7223224d3e8ab4bd4a7021f7b09221801972af47f5800d2662bf` |
| Deploy TaxiTariff | `79e264a876673f4ae6f856c1fe01b8be6fad6e25c3ae2f4cef0ad4e7a85c4c71` |
| Link callers | `6f78def76785bbf020648f67cb6e6b97cd5cb456b00eba5892299391f570508f` |
| Set union | `b192df0c4c194f7f8d436c53bd426470a857e4a2cbc04328a1ed1d3045afc158` |
| Link taxi tariff | `bca2aaf1809135d46ee711e14a441f228a30f691dca818426cd84e4aef8b9de6` |
| Bus/train split | `77c794f2e9073e31d684c7bad45d334724e9f1e2d23efa3e0252e49115905aff` |
| Taxi split | `ba8b468b7a39a2ce2c27a67defb9e4f123d580e8427e3d799ddd18480a80c58c` |
| Taxi operator | `cb7aa93e720386cc71fa59276c28c288535049e97f58e54a382dc438957e2ecf` |
| Register validator | `22e4a8bbf7f261bc0e7db319d5d54a46ea3d8983590f3888154d146d6cd2263e` |
| Set tariff | `52142d7fca355f63df3e4483878246dd67855d5d6b1e5ac4b17fe6a52b995dab` |

`MAX_BATCH` is 40. A simulated and then submitted batch of 40 distinct bus taps (cards 8001–8040, 6 GHS each, client sequences 1–40) returned Ok for every row.

| Resource | Used | Cap |
|---|---:|---:|
| Instructions | 68,326,067 | 400,000,000 |
| Write bytes | 21,316 | 132,096 |
| Disk-read bytes | 144 | 200,000 |
| Footprint entries | 213 (47 read-only + 166 read-write) | 400 |
| Read-write entries | 166 | 200 |

| Step | Hash |
|---|---|
| 40-tap batch | `8c3b41aff8854c42cdcccb8bfa730165818eae6b289146008699304a5be13d19` |

The app then queued two taps offline on card 3301 (bus 5.00 GHS, train 4.00 GHS with the transfer discount) and rejected blocked card 3302 locally. Sync settled both taps. Re-submitting that batch returned Duplicate and did not charge again.

| Step | Hash |
|---|---|
| Card 3301 top up | `af2dcc32fb44cfcc0d57b66c632e21ea25b215a29ab759d7d04647601e62ae51` |
| Offline batch | `98f306eba5ccb961ad1e383e9e2e3d8db0bfda6ac2954674cbd78dfa4de1c66b` |
| Replay of that batch | `bb1f274f3cf1e9d706378cc308b35af73a6e2c60f1a07155b9137e281468d040` |

Wasm after `stellar contract build`:

| Wasm | Bytes |
|---|---:|
| `fare_engine.wasm` | 14,256 |
| `settlement.wasm` | 8,474 |
| `taxi_tariff.wasm` | 8,091 |

Each is under the 128 KiB limit (131,072 bytes).
