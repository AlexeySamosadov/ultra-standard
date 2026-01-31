# Salvador Credit System - Lightning BTC + TON UEP

## Overview

Кредитная система для Сальвадора, использующая:
- **Lightning Network** — для ввода/вывода нативного BTC (UX layer)
- **TON Blockchain (UEP Standard)** — для всей логики (execution layer)

## Core Concept: "Lightning UX, TON Engine"

Пользователь видит только Lightning — привычный интерфейс для Сальвадора.
Вся логика работает на TON — быстро, дёшево, с полным функционалом UEP.
Получатель может быть ЛЮБОЙ Lightning кошелёк — не обязательно наш app.

```
┌─────────────────────────────────────────────────────────────────┐
│                    USER EXPERIENCE                              │
│                                                                 │
│   "Отправляю Bitcoin"           "Получаю Bitcoin"              │
│         ↓                              ↑                        │
│   Lightning Invoice              Lightning Payment              │
│         ↓                              ↑                        │
├─────────────────────────────────────────────────────────────────┤
│                    UNDER THE HOOD                               │
│                                                                 │
│   ┌─────────┐    ┌─────────────┐    ┌─────────┐                │
│   │ Bridge  │───▶│  TON UEP    │───▶│ Bridge  │                │
│   │   IN    │    │             │    │   OUT   │                │
│   └─────────┘    │  • uBTC     │    └────┬────┘                │
│                  │  • Credit   │         │                      │
│                  │  • Scores   │         ▼                      │
│                  │  • Collect  │    ANY Lightning               │
│                  └─────────────┘    wallet (Chivo,              │
│                                     Muun, Phoenix)              │
└─────────────────────────────────────────────────────────────────┘
```

### Key Benefits

| Aspect | Benefit |
|--------|---------|
| **UX** | Users see only Lightning — familiar in El Salvador |
| **Speed** | TON ~5 sec (not 10 min Bitcoin on-chain) |
| **Fees** | TON ~$0.01 + Lightning ~$0.001 |
| **Compatibility** | Recipient needs ANY Lightning wallet, not our app |
| **Features** | Full UEP: credits, collectors, ROI scoring, governance |
| **Scale** | TON sharding = millions of users |

### Example: Send to non-app user

```
Alice (our app) → Bob (Chivo wallet, NOT our app)

1. Alice: "Send 0.001 BTC to Bob" (enters Lightning address)
2. App: burns 0.001 uBTC on TON
3. Bridge: detects burn event
4. Bridge: pays 0.001 BTC to Bob's Lightning address
5. Bob: receives BTC in Chivo (knows nothing about TON)

Time: ~10 seconds
Fee: ~$0.02
```

```
┌────────────────────────────────────────────────────────┐
│                                                        │
│   Lightning Network          TON (UEP Standard)        │
│   ┌──────────────┐          ┌───────────────────┐     │
│   │              │          │                   │     │
│   │  Native BTC  │── Bridge ──▶  uBTC (wrapped) │     │
│   │              │          │                   │     │
│   │  Комиссии:   │          │  • Credit Score   │     │
│   │  ~1-10 sat   │          │  • Займы в BTC    │     │
│   │  (~$0.001)   │          │  • Collectors     │     │
│   │              │          │  • ROI система    │     │
│   └──────────────┘          └───────────────────┘     │
│                                                        │
└────────────────────────────────────────────────────────┘
```

## Why Lightning BTC (not USDT)

| Aspect | Lightning USDT | Lightning BTC |
|--------|----------------|---------------|
| **Maturity** | New (Taproot Assets) | Battle-tested |
| **Liquidity** | Few channels | Huge network |
| **Regulation** | Gray area | Legal tender in El Salvador |
| **UX** | "What is USDT?" | "Bitcoin - everyone knows" |
| **Fees** | ~10-50 sat | ~1-10 sat |

## Credit System in BTC

### Flow Example

```
User deposits: 0.01 BTC ($600 at $60k rate)
                     ↓
Receives: 0.01 uBTC on TON
                     ↓
Credit Score = 500 → can borrow up to 0.002 BTC ($120)
                     ↓
Loan issued in uBTC, UI shows: "$120 (0.002 BTC)"
                     ↓
Oracle updates BTC/USD rate every N minutes
                     ↓
Liquidation if collateral ratio < 120% (in USD equivalent)
```

### Loan Calculation

```
max_loan_usd = score × multiplier  // e.g. $100
max_loan_btc = max_loan_usd / btc_price  // in satoshi
```

## New Contracts Needed

### 1. PriceOracle.fc

```func
;; BTC/USD price oracle
const op::update_price = 0x70;

;; Storage: admin | price_cents | last_update
(slice, int, int) load_data() inline {
    slice ds = get_data().begin_parse();
    return (ds~load_msg_addr(), ds~load_uint(64), ds~load_uint(32));
}

() recv_internal(int balance, int msg_value, cell in_msg_full, slice body) impure {
    ;; Only authorized oracles can update price
    ;; price in cents: $60,000 = 6000000
}

(int) get_btc_usd_price() method_id {
    (_, int price, _) = load_data();
    return price;
}
```

### 2. LightningBridge.fc

```func
;; Bridge between Lightning and TON
;; Uses MPC/federation for security

const op::mint_from_lightning = 0x80;
const op::burn_to_lightning = 0x81;

;; Receives proof from MPC signers
;; Calls Vault to mint uBTC
```

### 3. Modified CreditPool.fc

```func
;; Loan limits in USD, disbursement in BTC
int btc_price = oracle.get_btc_usd_price();
int max_loan_usd = score * multiplier;  // e.g. $100
int max_loan_satoshi = muldiv(max_loan_usd, 100000000, btc_price);
```

## User Flows

### Deposit (Lightning → TON)

```
1. User opens app → sees Lightning QR/invoice
2. Pays 0.01 BTC from Chivo/Muun/Phoenix wallet
3. Bridge detects payment → mints 0.01 uBTC on TON
4. App shows: "Balance: 0.01 BTC ($600)"
```

### Borrow

```
1. User: "I want to borrow $100"
2. App: "Your limit is $120 (score 500). OK?"
3. User confirms → receives 0.00167 uBTC
4. Debt: $100 + 5% = $105 (repay in 30 days)
```

### Withdraw (TON → Lightning)

```
1. User: "Withdraw 0.005 BTC"
2. Enters Lightning address (lnbc...)
3. Vault burns uBTC → Bridge pays via Lightning
4. Instant receipt on wallet
```

## Project Structure

```
salvador-credit/
├── contracts/           # TON FunC (copy from ultra-standard)
│   ├── UepMaster.fc
│   ├── ShardV8.fc
│   ├── CreditPool.fc
│   ├── CreditRegistry.fc
│   ├── Vault.fc         # uBTC vault
│   ├── PriceOracle.fc   # NEW: BTC/USD price
│   └── LightningBridge.fc # NEW: bridge
├── bridge/              # Bridge backend (Node.js)
│   ├── lnd-client.ts    # Lightning Node connection
│   ├── ton-client.ts    # TON minting
│   └── mpc-signer.ts    # Multi-party signing
├── ios/                 # Swift app
│   ├── Lightning/       # Invoice generation
│   ├── Credit/          # Loans UI
│   └── Wallet/          # uBTC balance
└── oracle/              # Price feed
    └── price-updater.ts # Binance/Coinbase → Oracle contract
```

## Advantages for El Salvador

1. **"Bitcoin is law"** — fully legal
2. **Chivo compatible** — people already have Lightning wallets
3. **Microloans** — exactly what unbanked population needs
4. **Collectors = jobs** — locals can earn by collecting debts

## Technical Comparison

| Feature | Pure DLC (Bitcoin) | Lightning + TON UEP |
|---------|-------------------|---------------------|
| Speed | 10+ min | ~5 sec (TON) + instant (LN) |
| Fees | $1-10 | ~$0.01 |
| Credit scoring | Need oracle | Built-in (ShardV8) |
| Collectors | Complex | Ready (ROI-based) |
| Governance | Not possible | Built-in |
| Gasless | No | Yes (GasStation) |
| Sharding | No | 16 shards |

## Security Considerations

### Bridge Security

- **MPC (Multi-Party Computation)** — no single point of failure
- **Federation** — 3-of-5 or 5-of-7 signers
- **Rate limits** — max deposit/withdrawal per hour
- **Monitoring** — alerts on unusual activity

### Oracle Security

- **Multiple sources** — Binance, Coinbase, Kraken
- **Median price** — prevents manipulation
- **Staleness check** — reject old prices
- **Admin multisig** — for emergency updates

## Next Steps

1. [ ] Create PriceOracle.fc contract
2. [ ] Design LightningBridge.fc with MPC
3. [ ] Modify CreditPool for USD-denominated limits
4. [ ] Build bridge backend (LND + TON)
5. [ ] iOS app with Lightning integration
6. [ ] Testing on testnet (TON + Lightning)
7. [ ] Security audit
8. [ ] Mainnet deployment

## Related Files

- `/contracts/ShardV8.fc` — UEP token with credit scoring
- `/contracts/CreditPool.fc` — lending pool
- `/contracts/CreditRegistry.fc` — global credit scores
- `/contracts/Vault.fc` — wrapping mechanism
- `/contracts/VaultFactory.fc` — vault deployment
