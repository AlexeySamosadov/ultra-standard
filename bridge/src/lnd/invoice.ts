import { EventEmitter } from 'events';
import pino from 'pino';
import { LndClient, Invoice } from './client';
import { createHash } from 'crypto';

const logger = pino({ name: 'invoice-manager' });

export interface DepositRequest {
  amountSats: bigint;
  tonAddress: string;
}

export interface DepositInvoice {
  paymentRequest: string;
  paymentHash: string;
  amountSats: bigint;
  tonAddress: string;
  expiry: number;
  createdAt: Date;
}

export interface SettledDeposit {
  paymentHash: Buffer;
  amountSats: bigint;
  tonAddress: string;
  settledAt: Date;
}

export class InvoiceManager extends EventEmitter {
  private pendingDeposits: Map<string, DepositInvoice> = new Map();

  constructor(private lndClient: LndClient) {
    super();
    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    this.lndClient.on('invoice_settled', (invoice: Invoice) => {
      this.handleSettledInvoice(invoice);
    });
  }

  async createDepositInvoice(request: DepositRequest): Promise<DepositInvoice> {
    // Validate TON address format (basic check)
    if (!this.isValidTonAddress(request.tonAddress)) {
      throw new Error('Invalid TON address format');
    }

    // Create memo with TON address for tracking
    const memo = `SC Deposit: ${request.tonAddress}`;

    // Create invoice
    const result = await this.lndClient.addInvoice(request.amountSats, memo, 3600); // 1 hour expiry

    const deposit: DepositInvoice = {
      paymentRequest: result.paymentRequest,
      paymentHash: result.rHash.toString('hex'),
      amountSats: request.amountSats,
      tonAddress: request.tonAddress,
      expiry: 3600,
      createdAt: new Date(),
    };

    // Store pending deposit
    this.pendingDeposits.set(deposit.paymentHash, deposit);

    logger.info(
      {
        paymentHash: deposit.paymentHash,
        amountSats: deposit.amountSats.toString(),
        tonAddress: deposit.tonAddress,
      },
      'Created deposit invoice'
    );

    return deposit;
  }

  private handleSettledInvoice(invoice: Invoice): void {
    const paymentHash = invoice.paymentHash.toString('hex');
    const pending = this.pendingDeposits.get(paymentHash);

    if (!pending) {
      // Not a deposit invoice we're tracking
      logger.debug({ paymentHash }, 'Settled invoice not tracked as deposit');
      return;
    }

    // Parse TON address from memo
    const tonAddress = this.parseTonAddressFromMemo(invoice.memo);

    if (!tonAddress) {
      logger.warn({ paymentHash, memo: invoice.memo }, 'Could not parse TON address from memo');
      return;
    }

    const settled: SettledDeposit = {
      paymentHash: invoice.paymentHash,
      amountSats: invoice.amtPaidSat || pending.amountSats,
      tonAddress,
      settledAt: new Date(invoice.settleDate ? invoice.settleDate * 1000 : Date.now()),
    };

    // Remove from pending
    this.pendingDeposits.delete(paymentHash);

    logger.info(
      {
        paymentHash,
        amountSats: settled.amountSats.toString(),
        tonAddress: settled.tonAddress,
      },
      'Deposit settled'
    );

    // Emit event for processing
    this.emit('deposit_settled', settled);
  }

  private parseTonAddressFromMemo(memo: string): string | null {
    // Format: "SC Deposit: EQ..."
    const match = memo.match(/SC Deposit:\s*(EQ[A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  }

  private isValidTonAddress(address: string): boolean {
    // Basic TON address validation
    // TON addresses start with EQ or UQ and are base64url encoded
    return /^(EQ|UQ)[A-Za-z0-9_-]{46}$/.test(address);
  }

  getDepositStatus(paymentHash: string): DepositInvoice | undefined {
    return this.pendingDeposits.get(paymentHash);
  }

  async lookupDepositStatus(
    paymentHash: string
  ): Promise<{ status: string; invoice?: Invoice; deposit?: DepositInvoice }> {
    const pending = this.pendingDeposits.get(paymentHash);

    try {
      const invoice = await this.lndClient.lookupInvoice(Buffer.from(paymentHash, 'hex'));

      return {
        status: invoice.state.toLowerCase(),
        invoice,
        deposit: pending,
      };
    } catch {
      if (pending) {
        return {
          status: 'pending',
          deposit: pending,
        };
      }
      return { status: 'not_found' };
    }
  }

  // Calculate payment hash from invoice for verification
  static hashPaymentPreimage(preimage: Buffer): Buffer {
    return createHash('sha256').update(preimage).digest();
  }

  // Start watching for invoice settlements
  startWatching(): void {
    this.lndClient.subscribeInvoices();
    logger.info('Started watching for invoice settlements');
  }
}
