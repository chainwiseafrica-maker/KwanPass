# Testnet record

Run on 2026-11-26 against Stellar Testnet (protocol 30, passphrase `Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org`). Friendbot funded every identity. `scripts/testnet-setup.sh` and `scripts/testnet-demo.sh` both exited 0.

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

Wave 2 signing seeds were not on this machine, so this run deployed a new KGHS SAC, Settlement, FareEngine, and TaxiTariff and linked them again. The fare rules, the split, and the role names are unchanged. Public ids below replace the Wave 2 table for the app. They are also in `apps/web/public/kwanpass.config.json`.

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
