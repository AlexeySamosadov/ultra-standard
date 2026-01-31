# Lightning-TON Bridge Architecture

## Salvador Credit: Lightning Network to TON Bridge

This document describes the secure bridge architecture for connecting Bitcoin's Lightning Network to TON blockchain, enabling BTC deposits/withdrawals for the Salvador Credit undercollateralized lending platform.

---

## Table of Contents

1. [Overview](#overview)
2. [Security Model Decision](#security-model-decision)
3. [Bridge Components](#bridge-components)
4. [Key Management](#key-management)
5. [Deposit Flow (Lightning to TON)](#deposit-flow-lightning-to-ton)
6. [Withdrawal Flow (TON to Lightning)](#withdrawal-flow-ton-to-lightning)
7. [Rate Limiting](#rate-limiting)
8. [Emergency Procedures](#emergency-procedures)
9. [Smart Contract: LightningBridge.fc](#smart-contract-lightningbridgefc)
10. [Backend Services](#backend-services)
11. [Monitoring and Alerting](#monitoring-and-alerting)
12. [Deployment Checklist](#deployment-checklist)

---

## Overview

### Problem Statement

El Salvador users have BTC in Lightning wallets (Chivo, Phoenix, etc.). Salvador Credit provides undercollateralized loans on TON blockchain. We need a secure bridge to:

1. Accept BTC via Lightning, mint uBTC on TON
2. Burn uBTC on TON, pay BTC via Lightning

### Design Goals

- **Security First**: Threshold signatures, no single point of failure
- **Speed**: Sub-minute deposits (Lightning ~instant, TON ~5s)
- **Low Fees**: Lightning fees ~1-10 sats, TON fees ~0.01 USD
- **Reliability**: 99.9% uptime, automatic failover
- **Auditability**: Every operation cryptographically verifiable

### Architecture Diagram

```
+------------------+     Lightning     +------------------+
|                  |    Payment        |                  |
|  User's Wallet   | ----------------> |  LND/CLN Node    |
|  (Chivo, etc.)   |                   |  (Bridge Node)   |
|                  |                   |                  |
+------------------+                   +--------+---------+
                                                |
                                                v
                                       +--------+---------+
                                       |                  |
                                       |  lnd-watcher.ts  |
                                       |  (Event Monitor) |
                                       |                  |
                                       +--------+---------+
                                                |
                                                v
+------------------+                   +--------+---------+
|                  |    Threshold      |                  |
|  MPC Signer 1    | <---------------> | mpc-coordinator  |
|  (HSM Protected) |    Signatures     |     .ts          |
|                  |                   |                  |
+------------------+                   +--------+---------+
                                                |
+------------------+                            |
|                  |                            v
|  MPC Signer 2    |                   +--------+---------+
|  (HSM Protected) |                   |                  |
|                  |                   | LightningBridge  |
+------------------+                   |     .fc          |
                                       |  (TON Contract)  |
+------------------+                   +--------+---------+
|                  |                            |
|  MPC Signer 3    |                            v
|  (HSM Protected) |                   +--------+---------+
|                  |                   |                  |
+------------------+                   |   UEP Master     |
                                       |   (uBTC Token)   |
                                       |                  |
                                       +--------+---------+
                                                |
                                                v
                                       +--------+---------+
                                       |                  |
                                       |  User's Wallet   |
                                       |  (TON/Tonkeeper) |
                                       |                  |
                                       +------------------+
```

---

## Security Model Decision

### Options Analyzed

| Approach | Pros | Cons | Risk Level |
|----------|------|------|------------|
| **Federation (Multisig)** | Simple, proven (WBTC model) | Centralized trust, collusion risk | Medium |
| **MPC (Threshold Signatures)** | No single key exposure, proactive security | Complex setup, requires HSMs | Low |
| **Atomic Swaps (HTLCs)** | Trustless, no custodian | Requires counterparty, liquidity issues | Low but slow |
| **Optimistic Bridge** | Fast, capital efficient | 7-day dispute period, griefing | High |

### Decision: MPC with HSM

**We chose MPC (Multi-Party Computation) with HSM backing** for the following reasons:

1. **No Single Point of Failure**: Unlike federation where N keys exist independently, MPC computes signatures without any party ever holding the full key.

2. **Proactive Security**: Key shares can be refreshed periodically. Even if an attacker compromises t-1 shares, refreshing invalidates stolen shares.

3. **HSM Integration**: Each MPC party runs inside an HSM (AWS CloudHSM, YubiHSM, or Thales Luna), providing:
   - Tamper-evident hardware
   - Key material never leaves the HSM
   - FIPS 140-2 Level 3 certification

4. **Threshold Configuration**: **3-of-5 threshold** chosen for:
   - Liveness: 2 parties can go offline, bridge continues
   - Security: Attacker must compromise 3 parties simultaneously
   - Geographic distribution across 5 jurisdictions

### Why Not Atomic Swaps?

Atomic swaps would be ideal for trustlessness, but:
- Lightning HTLCs require online counterparty
- No liquidity providers in El Salvador market initially
- Complex UX (users must run full Lightning node or trust LSP)

We may add atomic swap support later as a secondary option for power users.

---

## Bridge Components

### 1. Lightning Node (LND/CLN)

**Recommended: LND v0.18+** (better gRPC API, easier automation)

```yaml
# lnd.conf
[Application Options]
alias=salvador-credit-bridge
listen=0.0.0.0:9735
rpclisten=localhost:10009
restlisten=localhost:8080

[Bitcoin]
bitcoin.active=true
bitcoin.mainnet=true
bitcoin.node=bitcoind

[Bitcoind]
bitcoind.rpchost=localhost:8332
bitcoind.rpcuser=bridge
bitcoind.zmqpubrawblock=tcp://127.0.0.1:28332
bitcoind.zmqpubrawtx=tcp://127.0.0.1:28333

[Routing]
routing.assumechanactive=true

[Watchtower]
watchtower.active=true
```

**Node Requirements:**
- 8+ vCPUs, 32GB RAM, 2TB NVMe SSD
- 10+ BTC channel capacity (20 channels minimum)
- Autopilot disabled (manual channel management)
- Connected to major LSPs (ACINQ, Breez, LNBig)

### 2. TON Bridge Contract (LightningBridge.fc)

See [Smart Contract Section](#smart-contract-lightningbridgefc) for full implementation.

Key features:
- Threshold signature verification (Ed25519)
- Replay protection via payment_hash tracking
- Rate limiting (per-tx, hourly, daily)
- Emergency pause mechanism
- Pending withdrawal management

### 3. MPC Signer Service

**Technology: [Fireblocks MPC](https://www.fireblocks.com/) or self-hosted [tss-lib](https://github.com/bnb-chain/tss-lib)**

For self-hosted implementation:

```typescript
// mpc-node/config.ts
export const MPC_CONFIG = {
  threshold: 3,          // t signatures required
  parties: 5,            // n total parties
  keyRefreshInterval: 7 * 24 * 3600 * 1000,  // Weekly key refresh
  signatureTimeout: 30_000,  // 30s timeout for signing round
  hsmType: 'yubihsm2',   // Or 'cloudhsm', 'thales'
};
```

Each MPC party runs in isolated infrastructure:
- **Party 1**: AWS us-east-1, CloudHSM
- **Party 2**: GCP europe-west1, YubiHSM
- **Party 3**: Azure eastasia, Thales Luna
- **Party 4**: Self-hosted (El Salvador), YubiHSM
- **Party 5**: Self-hosted (backup), YubiHSM

### 4. Monitoring Stack

```yaml
# docker-compose.monitoring.yml
services:
  prometheus:
    image: prom/prometheus:v2.47.0
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
    ports:
      - "9090:9090"

  grafana:
    image: grafana/grafana:10.1.0
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}

  alertmanager:
    image: prom/alertmanager:v0.26.0
    volumes:
      - ./alertmanager.yml:/etc/alertmanager/alertmanager.yml
    ports:
      - "9093:9093"

  loki:
    image: grafana/loki:2.9.0
    ports:
      - "3100:3100"
```

---

## Key Management

### Key Hierarchy

```
Master Seed (MPC distributed)
    |
    +-- Lightning Node Key (LND macaroon + TLS cert)
    |
    +-- TON Bridge Admin Key (Ed25519)
    |
    +-- MPC Signing Key (threshold distributed)
         |
         +-- Share 1 (HSM Party 1)
         +-- Share 2 (HSM Party 2)
         +-- Share 3 (HSM Party 3)
         +-- Share 4 (HSM Party 4)
         +-- Share 5 (HSM Party 5)
```

### HSM Configuration (YubiHSM 2)

```bash
# Initialize YubiHSM
yubihsm-shell
> connect
> session open 1 password
> put asymmetric 0 0 mpc-share-1 1 sign-eddsa ed25519
> get objectinfo 0 asymmetric 100
```

### Key Ceremony Procedure

1. **Initialization** (one-time):
   - All 5 parties connect to secure ceremony room
   - Run DKG (Distributed Key Generation) protocol
   - Each party stores their share in HSM
   - Public key registered in LightningBridge.fc

2. **Weekly Refresh**:
   - Automated refresh every 7 days
   - Old shares invalidated
   - No key material exposed during refresh

3. **Emergency Rotation**:
   - If any party compromised
   - Requires 3/5 parties to initiate
   - New DKG with same or different parties

---

## Deposit Flow (Lightning to TON)

### Sequence Diagram

```
User              API               LND           lnd-watcher      MPC           Bridge.fc      User TON
  |                |                 |                |             |                |            |
  |--1. Request--->|                 |                |             |                |            |
  |   Deposit      |                 |                |             |                |            |
  |                |--2. Create----->|                |             |                |            |
  |                |   Invoice       |                |             |                |            |
  |<--3. Invoice---|                 |                |             |                |            |
  |   (bolt11)     |                 |                |             |                |            |
  |                |                 |                |             |                |            |
  |--4. Pay Invoice (Lightning)----->|                |             |                |            |
  |                |                 |                |             |                |            |
  |                |                 |--5. Payment--->|             |                |            |
  |                |                 |   Settled      |             |                |            |
  |                |                 |                |--6. Request |                |            |
  |                |                 |                |   Signatures|                |            |
  |                |                 |                |             |--7. Sign       |            |
  |                |                 |                |             |   (3/5)        |            |
  |                |                 |                |<--8. Sigs---|                |            |
  |                |                 |                |             |                |            |
  |                |                 |                |--9. mint_from_lightning----->|            |
  |                |                 |                |             |                |            |
  |                |                 |                |             |                |--10. Mint->|
  |                |                 |                |             |                |   uBTC     |
  |<--11. Deposit Complete------------------------------------------|                |            |
```

### Step-by-Step

1. **User requests deposit** via API:
   ```bash
   POST /api/v1/deposit
   {
     "amount_sats": 100000,
     "ton_address": "EQC...abc"
   }
   ```

2. **API creates Lightning invoice** via LND:
   ```typescript
   const invoice = await lnd.addInvoice({
     value: amountSats,
     memo: `SC Deposit: ${tonAddress}`,
     expiry: 3600,  // 1 hour
   });
   ```

3. **Return invoice to user** (BOLT11 string + QR code)

4. **User pays invoice** from their Lightning wallet

5. **lnd-watcher detects payment**:
   ```typescript
   const subscription = lnd.subscribeToInvoices();
   subscription.on('invoice_updated', async (invoice) => {
     if (invoice.state === 'SETTLED') {
       await processDeposit(invoice);
     }
   });
   ```

6. **Request MPC signatures** for mint operation:
   ```typescript
   const messageHash = sha256(
     Buffer.concat([
       Buffer.from('MINT'),
       paymentHash,
       encodeAmount(amount),
       sha256(recipientAddress),
       encodeNonce(nonce)
     ])
   );
   const signatures = await mpcCoordinator.requestSignatures(messageHash);
   ```

7. **MPC parties sign** (3 of 5 must respond within 30s)

8. **Submit to TON blockchain**:
   ```typescript
   await tonClient.sendMessage(bridgeAddress, {
     op: 0xb0,  // mint_from_lightning
     queryId,
     paymentHash,
     amount,
     recipient: tonAddress,
     signatures,
   });
   ```

9. **Bridge contract mints uBTC** via UEP Master

10. **User receives uBTC** in their TON wallet

### Timing

| Step | Duration |
|------|----------|
| Invoice creation | ~100ms |
| Lightning payment | 1-10s |
| MPC signing round | 5-30s |
| TON transaction | 3-5s |
| **Total** | **10-45s** |

---

## Withdrawal Flow (TON to Lightning)

### Sequence Diagram

```
User TON        ton-watcher       MPC           LND          User Lightning
    |               |              |             |                |
    |--1. Burn---->|               |             |                |
    |   uBTC       |               |             |                |
    |   + Invoice  |               |             |                |
    |               |--2. Burn---->|             |                |
    |               |   Detected   |             |                |
    |               |              |--3. Sign    |                |
    |               |              |   Payment   |                |
    |               |              |             |                |
    |               |              |--4. Pay---->|                |
    |               |              |   Invoice   |                |
    |               |              |             |--5. Forward--->|
    |               |              |             |   Payment      |
    |               |              |<-6. Preimage|                |
    |               |              |             |                |
    |               |<--7. Confirm-|             |                |
    |               |   Withdrawal |             |                |
    |               |              |             |                |
    |<--8. Status---|              |             |                |
    |   Update      |              |             |                |
```

### Step-by-Step

1. **User burns uBTC on TON**:
   ```typescript
   // User calls burn_to_lightning on Bridge contract
   await tonClient.sendMessage(bridgeAddress, {
     op: 0xb1,  // burn_to_lightning
     queryId,
     amount: amountNano,  // In nano-uBTC (satoshis)
     lightningInvoice: invoiceCell,
   });
   ```

2. **ton-watcher detects burn event**:
   ```typescript
   const transactions = await tonClient.getTransactions(bridgeAddress);
   for (const tx of transactions) {
     if (isBurnEvent(tx)) {
       await processWithdrawal(tx);
     }
   }
   ```

3. **MPC signs Lightning payment authorization**:
   ```typescript
   const paymentAuth = await mpcCoordinator.requestSignatures({
     type: 'LIGHTNING_PAYMENT',
     withdrawalId,
     invoice: bolt11Invoice,
     maxFeeSats: amount * 0.01,  // 1% max fee
   });
   ```

4. **LND pays the invoice**:
   ```typescript
   const payment = await lnd.payInvoice({
     payment_request: bolt11Invoice,
     fee_limit_sat: maxFeeSats,
     timeout_seconds: 60,
   });
   ```

5. **User receives BTC** on their Lightning wallet

6. **Get payment preimage** (cryptographic proof)

7. **Confirm withdrawal on TON**:
   ```typescript
   await tonClient.sendMessage(bridgeAddress, {
     op: 0xb2,  // confirm_withdrawal
     queryId,
     withdrawalId,
     preimage,
     signatures,
   });
   ```

8. **User sees completed status**

### Failure Handling

| Failure | Action |
|---------|--------|
| Invoice expired | Auto-cancel after 24h, refund uBTC |
| Payment stuck | Retry up to 3 times with different routes |
| No route found | Notify user, suggest smaller amount |
| LND offline | Queue payment, retry when online |

---

## Rate Limiting

### Configuration

```typescript
// Default rate limits (adjustable via admin)
const RATE_LIMITS = {
  perTransaction: 1_000_000,      // 0.01 BTC max per tx
  perHour: 10_000_000,            // 0.1 BTC max per hour
  perDay: 100_000_000,            // 1 BTC max per day

  // Emergency limits (after pause/unpause)
  emergencyPerTx: 100_000,        // 0.001 BTC
  emergencyPerHour: 500_000,      // 0.005 BTC
};
```

### Limit Escalation

New bridges start with conservative limits:

| Phase | Per-TX | Per-Hour | Per-Day | Duration |
|-------|--------|----------|---------|----------|
| Beta | 0.001 BTC | 0.01 BTC | 0.1 BTC | 1 month |
| Limited | 0.01 BTC | 0.1 BTC | 1 BTC | 3 months |
| Production | 0.1 BTC | 1 BTC | 10 BTC | Ongoing |

### Smart Contract Implementation

```func
int check_and_update_rate_limits(int amount,
                                  int limit_per_tx, int limit_per_hour, int limit_per_day,
                                  int hourly_volume, int daily_volume,
                                  int last_hour_reset, int last_day_reset) inline {
    int current_time = now();

    ;; Per-tx check
    if (amount > limit_per_tx) { return 0; }

    ;; Reset hourly if needed
    if (current_time > last_hour_reset + 3600) {
        hourly_volume = 0;
    }

    ;; Reset daily if needed
    if (current_time > last_day_reset + 86400) {
        daily_volume = 0;
    }

    ;; Hourly check
    if (hourly_volume + amount > limit_per_hour) { return 0; }

    ;; Daily check
    if (daily_volume + amount > limit_per_day) { return 0; }

    return 1;
}
```

---

## Emergency Procedures

### Pause Trigger Conditions

**Automatic Pause** (via monitoring):
- 3+ failed signatures in 10 minutes
- Unusual volume spike (10x normal)
- MPC party goes offline unexpectedly
- Bitcoin mempool congestion (>500 sat/vB)

**Manual Pause** (any federation member):
```func
if (op == op::emergency_pause) {
    throw_unless(err::unauthorized, is_signer(signers_dict, sender));
    save_storage(..., 1, ...);  // paused = 1
}
```

### Unpause Procedure

Only admin can unpause (requires deliberate action):

1. Security team reviews incident
2. Root cause identified and mitigated
3. Admin signs unpause transaction
4. Optional: reduce rate limits temporarily

```func
if (op == op::emergency_unpause) {
    throw_unless(err::unauthorized, equal_slices(sender, admin));
    save_storage(..., 0, ...);  // paused = 0
}
```

### Stuck Withdrawal Recovery

If Lightning payment cannot be completed:

1. Wait 24 hours (automatic timeout)
2. User or admin calls `cancel_withdrawal`
3. uBTC refunded to user

```func
if (op == op::cancel_withdrawal) {
    ;; Check timeout exceeded
    throw_unless(err::withdrawal_timeout, now() > wd_timestamp + 86400);

    ;; Refund uBTC
    send_raw_message(begin_cell()
        .store_slice(ubtc_master)
        .store_uint(0x10, 32)  // mint
        .store_slice(wd_sender)
        .store_coins(wd_amount)
        .end_cell(), 1);
}
```

---

## Smart Contract: LightningBridge.fc

### Storage Layout

```
+----------+----------+--------+-----------+--------------+
| admin    | ubtc_    | paused | threshold | signers_     |
| MsgAddr  | master   | 1 bit  | 8 bits    | count        |
|          | MsgAddr  |        |           | 8 bits       |
+----------+----------+--------+-----------+--------------+
| total_minted | total_burned | nonce      |
| 120 bits     | 120 bits     | 64 bits    |
+--------------+--------------+------------+

[Ref 1: Rate Limits]
+----------------+----------------+---------------+
| rate_per_tx    | rate_per_hour  | rate_per_day  |
| 120 bits       | 120 bits       | 120 bits      |
+----------------+----------------+---------------+
| hourly_volume  | daily_volume   | last_hour_    | last_day_    |
| 120 bits       | 120 bits       | reset 32 bits | reset 32 bits|
+----------------+----------------+---------------+--------------+

[Ref 2: Dictionaries]
+---------------+----------------------+------------------+
| signers_dict  | pending_withdrawals  | processed_hashes |
| Dict<256,1>   | Dict<64, Withdrawal> | Dict<256, 32>    |
+---------------+----------------------+------------------+
```

### Operations

| Op Code | Name | Sender | Description |
|---------|------|--------|-------------|
| 0xb0 | mint_from_lightning | MPC Signer | Mint uBTC after Lightning deposit |
| 0xb1 | burn_to_lightning | Any User | Burn uBTC, request Lightning withdrawal |
| 0xb2 | confirm_withdrawal | MPC Signer | Confirm Lightning payment sent |
| 0xb3 | update_federation | Admin/Self | Add/remove signers, change threshold |
| 0xb4 | emergency_pause | Any Signer | Pause all operations |
| 0xb5 | emergency_unpause | Admin Only | Resume operations |
| 0xb6 | update_rate_limits | Admin | Adjust rate limits |
| 0xb7 | cancel_withdrawal | User/Admin | Cancel stuck withdrawal after timeout |

### Security Features

1. **Replay Protection**:
   - Each Lightning payment_hash tracked in `processed_hashes`
   - Cannot process same payment twice

2. **Threshold Signatures**:
   - Ed25519 signatures verified on-chain
   - Message includes nonce, amount, recipient hash

3. **Rate Limits**:
   - Per-transaction, hourly, and daily limits
   - Automatic counter reset

4. **Withdrawal Management**:
   - Pending withdrawals tracked with timestamps
   - 24-hour timeout for stuck withdrawals
   - Only owner or admin can cancel

---

## Backend Services

### lnd-watcher.ts

```typescript
// services/lnd-watcher.ts

import { createLnRpc } from '@radar/lnrpc';
import { EventEmitter } from 'events';

interface DepositEvent {
  paymentHash: Buffer;
  amount: bigint;
  memo: string;
  settledAt: Date;
}

export class LndWatcher extends EventEmitter {
  private lnd: any;
  private isRunning = false;

  constructor(
    private lndHost: string,
    private macaroonPath: string,
    private tlsCertPath: string
  ) {
    super();
  }

  async start(): Promise<void> {
    this.lnd = await createLnRpc({
      server: this.lndHost,
      macaroonPath: this.macaroonPath,
      tls: this.tlsCertPath,
    });

    this.isRunning = true;
    await this.watchInvoices();
  }

  private async watchInvoices(): Promise<void> {
    const subscription = await this.lnd.subscribeInvoices({});

    subscription.on('data', async (invoice: any) => {
      if (invoice.state === 'SETTLED') {
        const deposit: DepositEvent = {
          paymentHash: Buffer.from(invoice.r_hash, 'base64'),
          amount: BigInt(invoice.amt_paid_sat),
          memo: invoice.memo,
          settledAt: new Date(Number(invoice.settle_date) * 1000),
        };

        // Parse TON address from memo
        const tonAddress = this.parseMemo(deposit.memo);
        if (tonAddress) {
          this.emit('deposit', { ...deposit, tonAddress });
        }
      }
    });

    subscription.on('error', (err: Error) => {
      console.error('Invoice subscription error:', err);
      if (this.isRunning) {
        setTimeout(() => this.watchInvoices(), 5000);
      }
    });
  }

  private parseMemo(memo: string): string | null {
    // Format: "SC Deposit: EQ..."
    const match = memo.match(/SC Deposit: (EQ[A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  }

  async stop(): Promise<void> {
    this.isRunning = false;
  }
}
```

### ton-watcher.ts

```typescript
// services/ton-watcher.ts

import { TonClient, Address, Cell } from '@ton/ton';
import { EventEmitter } from 'events';

interface WithdrawalEvent {
  withdrawalId: bigint;
  sender: Address;
  amount: bigint;
  lightningInvoice: string;
  timestamp: number;
}

export class TonWatcher extends EventEmitter {
  private client: TonClient;
  private bridgeAddress: Address;
  private lastLt: bigint = 0n;
  private isRunning = false;

  constructor(endpoint: string, bridgeAddress: string) {
    super();
    this.client = new TonClient({ endpoint });
    this.bridgeAddress = Address.parse(bridgeAddress);
  }

  async start(): Promise<void> {
    this.isRunning = true;
    await this.watchTransactions();
  }

  private async watchTransactions(): Promise<void> {
    while (this.isRunning) {
      try {
        const transactions = await this.client.getTransactions(
          this.bridgeAddress,
          { limit: 20 }
        );

        for (const tx of transactions) {
          if (tx.lt <= this.lastLt) continue;

          const withdrawal = this.parseWithdrawal(tx);
          if (withdrawal) {
            this.emit('withdrawal', withdrawal);
          }

          this.lastLt = tx.lt;
        }
      } catch (err) {
        console.error('TON watcher error:', err);
      }

      await this.sleep(3000); // Poll every 3 seconds
    }
  }

  private parseWithdrawal(tx: any): WithdrawalEvent | null {
    try {
      const body = tx.inMessage?.body;
      if (!body) return null;

      const slice = body.beginParse();
      const op = slice.loadUint(32);

      if (op !== 0xb1) return null; // burn_to_lightning

      const queryId = slice.loadUint(64);
      const amount = slice.loadCoins();
      const invoiceCell = slice.loadRef();
      const invoiceSlice = invoiceCell.beginParse();
      const invoiceBytes = invoiceSlice.loadBuffer(invoiceSlice.remainingBits / 8);

      return {
        withdrawalId: BigInt(queryId), // Using queryId as withdrawalId for simplicity
        sender: tx.inMessage.info.src,
        amount,
        lightningInvoice: invoiceBytes.toString('utf8'),
        timestamp: tx.now,
      };
    } catch {
      return null;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async stop(): Promise<void> {
    this.isRunning = false;
  }
}
```

### mpc-coordinator.ts

```typescript
// services/mpc-coordinator.ts

import { createHash } from 'crypto';
import { EventEmitter } from 'events';

interface SignatureRequest {
  type: 'MINT' | 'CONFIRM';
  message: Buffer;
  timeout: number;
}

interface SignatureResult {
  signatures: Buffer;
  signersUsed: number[];
}

interface MpcParty {
  id: number;
  endpoint: string;
  publicKey: Buffer;
}

export class MpcCoordinator extends EventEmitter {
  private parties: MpcParty[];
  private threshold: number;
  private timeout: number;

  constructor(
    parties: MpcParty[],
    threshold: number,
    timeout: number = 30000
  ) {
    super();
    this.parties = parties;
    this.threshold = threshold;
    this.timeout = timeout;
  }

  async requestSignatures(request: SignatureRequest): Promise<SignatureResult> {
    const messageHash = createHash('sha256').update(request.message).digest();

    // Request signatures from all parties in parallel
    const responses = await Promise.allSettled(
      this.parties.map((party) =>
        this.requestSignatureFromParty(party, messageHash)
      )
    );

    // Collect successful signatures
    const signatures: { partyId: number; signature: Buffer }[] = [];
    for (let i = 0; i < responses.length; i++) {
      const response = responses[i];
      if (response.status === 'fulfilled' && response.value) {
        signatures.push({
          partyId: this.parties[i].id,
          signature: response.value,
        });
      }
    }

    // Check threshold
    if (signatures.length < this.threshold) {
      throw new Error(
        `Insufficient signatures: got ${signatures.length}, need ${this.threshold}`
      );
    }

    // Take first threshold signatures
    const usedSignatures = signatures.slice(0, this.threshold);

    // Encode for contract
    const encoded = this.encodeSignatures(usedSignatures);

    return {
      signatures: encoded,
      signersUsed: usedSignatures.map((s) => s.partyId),
    };
  }

  private async requestSignatureFromParty(
    party: MpcParty,
    messageHash: Buffer
  ): Promise<Buffer | null> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const response = await fetch(`${party.endpoint}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageHash: messageHash.toString('hex'),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Party ${party.id} returned ${response.status}`);
      }

      const { signature } = await response.json();
      return Buffer.from(signature, 'hex');
    } catch (err) {
      console.error(`Signature request to party ${party.id} failed:`, err);
      return null;
    }
  }

  private encodeSignatures(
    signatures: { partyId: number; signature: Buffer }[]
  ): Buffer {
    // Format: count:1 | [pubkey:32 | signature:64]...
    const parts: Buffer[] = [Buffer.from([signatures.length])];

    for (const sig of signatures) {
      const party = this.parties.find((p) => p.id === sig.partyId)!;
      parts.push(party.publicKey); // 32 bytes
      parts.push(sig.signature); // 64 bytes
    }

    return Buffer.concat(parts);
  }
}
```

### Main Orchestrator

```typescript
// services/bridge-orchestrator.ts

import { LndWatcher } from './lnd-watcher';
import { TonWatcher } from './ton-watcher';
import { MpcCoordinator } from './mpc-coordinator';
import { TonClient, Address, beginCell, toNano } from '@ton/ton';
import { createLnRpc } from '@radar/lnrpc';

export class BridgeOrchestrator {
  private lndWatcher: LndWatcher;
  private tonWatcher: TonWatcher;
  private mpcCoordinator: MpcCoordinator;
  private tonClient: TonClient;
  private lnd: any;
  private bridgeAddress: Address;

  constructor(config: BridgeConfig) {
    this.lndWatcher = new LndWatcher(
      config.lndHost,
      config.macaroonPath,
      config.tlsCertPath
    );

    this.tonWatcher = new TonWatcher(
      config.tonEndpoint,
      config.bridgeAddress
    );

    this.mpcCoordinator = new MpcCoordinator(
      config.mpcParties,
      config.mpcThreshold
    );

    this.tonClient = new TonClient({ endpoint: config.tonEndpoint });
    this.bridgeAddress = Address.parse(config.bridgeAddress);
  }

  async start(): Promise<void> {
    // Start LND watcher
    await this.lndWatcher.start();
    this.lndWatcher.on('deposit', this.handleDeposit.bind(this));

    // Start TON watcher
    await this.tonWatcher.start();
    this.tonWatcher.on('withdrawal', this.handleWithdrawal.bind(this));

    // Initialize LND for payments
    this.lnd = await createLnRpc({
      server: process.env.LND_HOST!,
      macaroonPath: process.env.MACAROON_PATH!,
      tls: process.env.TLS_CERT_PATH!,
    });

    console.log('Bridge orchestrator started');
  }

  private async handleDeposit(event: DepositEvent): Promise<void> {
    console.log(`Processing deposit: ${event.paymentHash.toString('hex')}`);

    try {
      // 1. Build mint message
      const nonce = await this.getCurrentNonce();
      const message = this.buildMintMessage(
        event.paymentHash,
        event.amount,
        event.tonAddress,
        nonce
      );

      // 2. Get MPC signatures
      const { signatures } = await this.mpcCoordinator.requestSignatures({
        type: 'MINT',
        message,
        timeout: 30000,
      });

      // 3. Submit to TON
      await this.submitMintTransaction(
        event.paymentHash,
        event.amount,
        event.tonAddress,
        signatures
      );

      console.log(`Deposit completed: ${event.paymentHash.toString('hex')}`);
    } catch (err) {
      console.error('Deposit processing failed:', err);
      // Alert monitoring
    }
  }

  private async handleWithdrawal(event: WithdrawalEvent): Promise<void> {
    console.log(`Processing withdrawal: ${event.withdrawalId}`);

    try {
      // 1. Validate invoice
      const decodedInvoice = await this.lnd.decodePayReq({
        pay_req: event.lightningInvoice,
      });

      // 2. Check amount matches (with tolerance for routing fees)
      const invoiceAmountSats = BigInt(decodedInvoice.num_satoshis);
      if (invoiceAmountSats > event.amount) {
        throw new Error('Invoice amount exceeds burned amount');
      }

      // 3. Get MPC authorization
      const { signatures } = await this.mpcCoordinator.requestSignatures({
        type: 'CONFIRM',
        message: this.buildPaymentAuthMessage(
          event.withdrawalId,
          event.lightningInvoice
        ),
        timeout: 30000,
      });

      // 4. Pay Lightning invoice
      const payment = await this.lnd.sendPaymentSync({
        payment_request: event.lightningInvoice,
        fee_limit_sat: Number(event.amount) * 0.01, // 1% max fee
        timeout_seconds: 60,
      });

      if (payment.payment_error) {
        throw new Error(`Lightning payment failed: ${payment.payment_error}`);
      }

      // 5. Confirm on TON
      await this.submitConfirmTransaction(
        event.withdrawalId,
        Buffer.from(payment.payment_preimage, 'base64'),
        signatures
      );

      console.log(`Withdrawal completed: ${event.withdrawalId}`);
    } catch (err) {
      console.error('Withdrawal processing failed:', err);
      // Alert monitoring, may need manual intervention
    }
  }

  private buildMintMessage(
    paymentHash: Buffer,
    amount: bigint,
    recipient: string,
    nonce: bigint
  ): Buffer {
    // Match contract's expected format
    return Buffer.concat([
      Buffer.from('MINT'),
      paymentHash,
      this.encodeCoins(amount),
      this.hashAddress(recipient),
      this.encodeNonce(nonce),
    ]);
  }

  // ... additional helper methods
}
```

---

## Monitoring and Alerting

### Metrics to Track

```yaml
# prometheus/bridge_metrics.yml
groups:
  - name: bridge_health
    rules:
      # Deposit latency
      - record: bridge_deposit_latency_seconds
        expr: histogram_quantile(0.95, bridge_deposit_duration_bucket)

      # Withdrawal success rate
      - record: bridge_withdrawal_success_rate
        expr: rate(bridge_withdrawals_completed[1h]) / rate(bridge_withdrawals_initiated[1h])

      # MPC signature latency
      - record: mpc_signature_latency_seconds
        expr: histogram_quantile(0.95, mpc_signature_duration_bucket)

      # Channel capacity utilization
      - record: lnd_channel_capacity_used
        expr: lnd_total_local_balance / lnd_total_capacity

  - name: bridge_alerts
    rules:
      # High latency alert
      - alert: BridgeHighLatency
        expr: bridge_deposit_latency_seconds > 60
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Bridge deposit latency is high"

      # Low success rate
      - alert: BridgeLowSuccessRate
        expr: bridge_withdrawal_success_rate < 0.95
        for: 10m
        labels:
          severity: critical
        annotations:
          summary: "Withdrawal success rate below 95%"

      # MPC party offline
      - alert: MpcPartyOffline
        expr: mpc_party_health == 0
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "MPC signing party {{ $labels.party_id }} is offline"

      # Channel imbalance
      - alert: ChannelImbalanced
        expr: lnd_channel_capacity_used < 0.2 or lnd_channel_capacity_used > 0.8
        for: 1h
        labels:
          severity: warning
        annotations:
          summary: "Lightning channel needs rebalancing"
```

### Alert Channels

```yaml
# alertmanager/config.yml
receivers:
  - name: 'bridge-critical'
    telegram_configs:
      - bot_token: '${TELEGRAM_BOT_TOKEN}'
        chat_id: '${TELEGRAM_CRITICAL_CHAT}'
    pagerduty_configs:
      - service_key: '${PAGERDUTY_KEY}'

  - name: 'bridge-warning'
    telegram_configs:
      - bot_token: '${TELEGRAM_BOT_TOKEN}'
        chat_id: '${TELEGRAM_OPS_CHAT}'

route:
  receiver: 'bridge-warning'
  routes:
    - match:
        severity: critical
      receiver: 'bridge-critical'
```

### Dashboard Panels

1. **Operations Overview**
   - Deposits/withdrawals per hour
   - Total volume (USD equivalent)
   - Success rate

2. **Latency**
   - P50/P95/P99 deposit latency
   - P50/P95/P99 withdrawal latency
   - MPC signing time

3. **Lightning Health**
   - Channel count and capacity
   - Inbound/outbound liquidity ratio
   - Failed payments by reason

4. **Security**
   - Pause status
   - Rate limit utilization
   - Signature failures

---

## Deployment Checklist

### Pre-Launch

- [ ] All 5 MPC parties deployed and tested
- [ ] HSMs initialized with key shares
- [ ] Key ceremony completed and documented
- [ ] LND node synced with 10+ BTC in channels
- [ ] Bridge contract deployed to TON mainnet
- [ ] Rate limits set to beta levels
- [ ] Monitoring and alerting configured
- [ ] Runbook documented for all failure scenarios
- [ ] Security audit completed
- [ ] Penetration testing passed

### Launch Day

- [ ] All team members on standby
- [ ] Communication channels ready
- [ ] Start with single small test deposit
- [ ] Verify end-to-end flow
- [ ] Monitor for 1 hour before announcing
- [ ] Gradually increase rate limits

### Post-Launch

- [ ] Daily review of metrics for first week
- [ ] Weekly security review for first month
- [ ] Monthly key refresh verification
- [ ] Quarterly full disaster recovery test

---

## Appendix

### Error Codes

| Code | Name | Description |
|------|------|-------------|
| 401 | unauthorized | Sender not authorized for this operation |
| 402 | paused | Bridge is paused |
| 403 | invalid_signature | MPC signature verification failed |
| 404 | replay_attack | Payment hash already processed |
| 405 | rate_limit_exceeded | Rate limit exceeded |
| 406 | insufficient_threshold | Not enough signatures |
| 407 | withdrawal_not_found | Withdrawal ID not in pending |
| 408 | withdrawal_timeout | Cannot cancel before 24h |
| 409 | invalid_amount | Amount is zero or negative |
| 410 | zero_address | Recipient address is empty |

### Gas Estimates

| Operation | Estimated Gas | ~USD Cost |
|-----------|---------------|-----------|
| mint_from_lightning | 0.05 TON | $0.01 |
| burn_to_lightning | 0.03 TON | $0.006 |
| confirm_withdrawal | 0.02 TON | $0.004 |
| cancel_withdrawal | 0.04 TON | $0.008 |
| emergency_pause | 0.01 TON | $0.002 |

### References

- [LND API Documentation](https://lightning.engineering/api-docs/api/lnd/)
- [TON FunC Documentation](https://docs.ton.org/develop/func/overview)
- [Threshold Signatures (tss-lib)](https://github.com/bnb-chain/tss-lib)
- [BOLT11 Invoice Specification](https://github.com/lightning/bolts/blob/master/11-payment-encoding.md)
