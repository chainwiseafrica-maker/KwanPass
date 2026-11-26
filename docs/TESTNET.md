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

The Wave 1 identity seeds were created on the deploy machine and were not stored in git. The web app therefore uses a second run of `scripts/testnet-setup.sh`. The wasm hashes and the economics match the deployment above. Public ids are in `apps/web/public/kwanpass.config.json` and `packages/kwanpass-clients/src/default-network.json`. Signing keys stay in `.env`.

| Contract | Id |
|---|---|
| KGHS SAC | `CARIID2D64N4BSPESD5JTKBOU3M4YARJG26LAWCGH7JK5ELWH3MTVJMB` |
| Settlement | `CDX64UOZ3NOYNOBOQW2KSFRYVJSQY5I3OYQ6EE5KXZU52QNRG6RAL6OP` |
| FareEngine | `CCEUYNALM5RK2QJLLDYMOQUS6SMBBN2KGISSAC72RSPPQQTP6ZFJ7YNQ` |
| TaxiTariff | `CB42WGDVPUYI46C7B37LU3PWKHMMIZWKFDQ5IPJN3C7O2PIILGMLKILB` |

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

Card 1002, driven through the web app on 2026-11-26. Top up 50 GHS. Bus charged 5.00. Train charged 4.00 with the transfer discount. A 3.2 km / 4 min quote of 21.60 was rejected by the daily cap. A 300 metre hop charged 10.90 and credited the driver 10.6275 immediately. Balance left on the card: 30.10 GHS.

| Step | Hash |
|---|---|
| Top up | `1809ce4c8c54b52a019d0044f28baa019b5ea2a66d692782b1977b24f7274e97` |
| Bus tap | `af6d56777d645b1227cc25ab9db81fc7f26e8497542fac54b9051987352514f5` |
| Train tap | `6055edb43cb769ee9f072808a41f479da847dc7178188605cb01c92f660a5842` |
| Taxi pay_trip | `1f11f26c3b9971486177e8d496ff722250acf11fbd41edcc33d6e4366b0c7bef` |
| Driver withdraw | `2fa00c85ba482b5ab967dc699246f3bafce239e804de74f9cc76f0122a28aff0` |
