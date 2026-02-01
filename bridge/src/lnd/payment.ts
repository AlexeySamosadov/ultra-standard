import { EventEmitter } from 'events';
import pino from 'pino';
import { LndClient, Payment } from './client';

const logger = pino({ name: 'payment-manager' });

export interface WithdrawalRequest {
  withdrawalId: bigint;
  lightningInvoice: string;
  amountSats: bigint;
  maxFeeSats: bigint;
}

export interface WithdrawalResult {
  withdrawalId: bigint;
  success: boolean;
  paymentHash?: string;
  preimage?: Buffer;
  feeSat?: bigint;
  error?: string;
}

export interface PendingWithdrawal {
  withdrawalId: bigint;
  lightningInvoice: string;
  amountSats: bigint;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: Date;
  retries: number;
  lastError?: string;
}

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 30000; // 30 seconds between retries

export class PaymentManager extends EventEmitter {
  private pendingWithdrawals: Map<string, PendingWithdrawal> = new Map();
  private processingQueue: WithdrawalRequest[] = [];
  private isProcessing = false;

  constructor(private lndClient: LndClient) {
    super();
  }

  async processWithdrawal(request: WithdrawalRequest): Promise<WithdrawalResult> {
    const withdrawalKey = request.withdrawalId.toString();

    // Check if already processing
    const existing = this.pendingWithdrawals.get(withdrawalKey);
    if (existing && existing.status === 'processing') {
      throw new Error(`Withdrawal ${withdrawalKey} is already being processed`);
    }

    // Validate invoice
    const decoded = await this.lndClient.decodePayReq(request.lightningInvoice);

    // Verify invoice amount matches request (with tolerance)
    if (decoded.numSatoshis > request.amountSats) {
      throw new Error(
        `Invoice amount ${decoded.numSatoshis} exceeds withdrawal amount ${request.amountSats}`
      );
    }

    // Store as pending
    const pending: PendingWithdrawal = {
      withdrawalId: request.withdrawalId,
      lightningInvoice: request.lightningInvoice,
      amountSats: request.amountSats,
      status: 'processing',
      createdAt: new Date(),
      retries: 0,
    };
    this.pendingWithdrawals.set(withdrawalKey, pending);

    logger.info(
      {
        withdrawalId: withdrawalKey,
        amountSats: request.amountSats.toString(),
        destination: decoded.destination.substring(0, 16) + '...',
      },
      'Processing withdrawal payment'
    );

    return this.executePayment(request);
  }

  private async executePayment(request: WithdrawalRequest): Promise<WithdrawalResult> {
    const withdrawalKey = request.withdrawalId.toString();
    const pending = this.pendingWithdrawals.get(withdrawalKey);

    if (!pending) {
      throw new Error(`Withdrawal ${withdrawalKey} not found`);
    }

    try {
      // Send payment
      const payment = await this.lndClient.sendPayment(
        request.lightningInvoice,
        request.maxFeeSats,
        60 // 60 second timeout
      );

      if (payment.status === 'SUCCEEDED') {
        pending.status = 'completed';
        this.pendingWithdrawals.set(withdrawalKey, pending);

        const result: WithdrawalResult = {
          withdrawalId: request.withdrawalId,
          success: true,
          paymentHash: payment.paymentHash,
          preimage: Buffer.from(payment.paymentPreimage, 'hex'),
          feeSat: payment.feeSat,
        };

        logger.info(
          {
            withdrawalId: withdrawalKey,
            paymentHash: payment.paymentHash,
            feeSat: payment.feeSat.toString(),
          },
          'Withdrawal payment succeeded'
        );

        this.emit('withdrawal_completed', result);
        return result;
      } else {
        throw new Error(payment.failureReason || 'Payment failed');
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      pending.lastError = error;
      pending.retries += 1;

      logger.warn(
        {
          withdrawalId: withdrawalKey,
          error,
          retries: pending.retries,
        },
        'Withdrawal payment failed'
      );

      // Retry if under limit
      if (pending.retries < MAX_RETRIES) {
        pending.status = 'pending';
        this.pendingWithdrawals.set(withdrawalKey, pending);

        // Schedule retry
        setTimeout(() => {
          this.executePayment(request).catch((retryErr) => {
            logger.error({ withdrawalId: withdrawalKey, error: retryErr }, 'Retry failed');
          });
        }, RETRY_DELAY_MS);

        return {
          withdrawalId: request.withdrawalId,
          success: false,
          error: `Payment failed, retrying (${pending.retries}/${MAX_RETRIES}): ${error}`,
        };
      }

      // Max retries exceeded
      pending.status = 'failed';
      this.pendingWithdrawals.set(withdrawalKey, pending);

      const result: WithdrawalResult = {
        withdrawalId: request.withdrawalId,
        success: false,
        error: `Payment failed after ${MAX_RETRIES} retries: ${error}`,
      };

      this.emit('withdrawal_failed', result);
      return result;
    }
  }

  getWithdrawalStatus(withdrawalId: bigint): PendingWithdrawal | undefined {
    return this.pendingWithdrawals.get(withdrawalId.toString());
  }

  // Get liquidity info for routing
  async getLiquidity(): Promise<{
    outbound: bigint;
    inbound: bigint;
    canPayAmount: bigint;
  }> {
    const balance = await this.lndClient.getChannelBalance();

    return {
      outbound: balance.localBalance,
      inbound: balance.remoteBalance,
      canPayAmount: balance.localBalance, // Simplified, actual max depends on routing
    };
  }

  // Check if we can pay a specific amount
  async canPay(amountSats: bigint): Promise<boolean> {
    const liquidity = await this.getLiquidity();
    return liquidity.outbound >= amountSats;
  }
}
