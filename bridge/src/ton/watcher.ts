import { Address, Cell } from '@ton/ton';
import { EventEmitter } from 'events';
import pino from 'pino';
import { TonClientWrapper } from './client';

const logger = pino({ name: 'ton-watcher' });

const OP_BURN_TO_LIGHTNING = 0xb1;

export interface BurnEvent {
  withdrawalId: bigint;
  sender: Address;
  amount: bigint;
  lightningInvoice: string;
  timestamp: number;
  transactionHash: string;
  lt: bigint;
}

export class TonWatcher extends EventEmitter {
  private bridgeAddress: Address;
  private lastLt: bigint = 0n;
  private isRunning = false;
  private pollInterval: number;

  constructor(
    private tonClient: TonClientWrapper,
    bridgeAddressString: string,
    pollIntervalMs: number = 3000
  ) {
    super();
    this.bridgeAddress = Address.parse(bridgeAddressString);
    this.pollInterval = pollIntervalMs;
  }

  async start(fromLt?: bigint): Promise<void> {
    if (this.isRunning) {
      logger.warn('Watcher already running');
      return;
    }

    this.isRunning = true;
    this.lastLt = fromLt || 0n;

    logger.info(
      {
        bridgeAddress: this.bridgeAddress.toString(),
        fromLt: this.lastLt.toString(),
      },
      'Starting TON watcher'
    );

    await this.poll();
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    logger.info('TON watcher stopped');
  }

  private async poll(): Promise<void> {
    while (this.isRunning) {
      try {
        await this.checkTransactions();
      } catch (err) {
        logger.error({ err }, 'Error polling transactions');
        this.emit('error', err);
      }

      await this.sleep(this.pollInterval);
    }
  }

  private async checkTransactions(): Promise<void> {
    const client = this.tonClient.getClient();

    const transactions = await client.getTransactions(this.bridgeAddress, {
      limit: 20,
    });

    // Process transactions in reverse order (oldest first)
    for (const tx of transactions.reverse()) {
      const txLt = BigInt(tx.lt);

      // Skip already processed transactions
      if (txLt <= this.lastLt) {
        continue;
      }

      // Try to parse as burn event
      const burnEvent = this.parseBurnEvent(tx);

      if (burnEvent) {
        logger.info(
          {
            withdrawalId: burnEvent.withdrawalId.toString(),
            sender: burnEvent.sender.toString(),
            amount: burnEvent.amount.toString(),
          },
          'Burn event detected'
        );

        this.emit('burn', burnEvent);
      }

      this.lastLt = txLt;
    }
  }

  private parseBurnEvent(tx: any): BurnEvent | null {
    try {
      // Get incoming message
      const inMsg = tx.inMessage;
      if (!inMsg || inMsg.info.type !== 'internal') {
        return null;
      }

      const body = inMsg.body;
      if (!body) {
        return null;
      }

      const slice = body.beginParse();

      // Check for remaining bits
      if (slice.remainingBits < 96) {
        return null;
      }

      const op = slice.loadUint(32);

      // Only process burn_to_lightning operations
      if (op !== OP_BURN_TO_LIGHTNING) {
        return null;
      }

      const queryId = slice.loadUint(64);
      const amount = slice.loadCoins();
      const invoiceRef = slice.loadRef();

      // Parse lightning invoice from ref
      const invoiceSlice = invoiceRef.beginParse();
      const invoiceBytes = invoiceSlice.loadBuffer(invoiceSlice.remainingBits / 8);
      const lightningInvoice = invoiceBytes.toString('utf8');

      // Get sender from incoming message
      const sender = inMsg.info.src;

      return {
        withdrawalId: BigInt(queryId), // Using queryId as withdrawal ID
        sender,
        amount,
        lightningInvoice,
        timestamp: tx.now,
        transactionHash: tx.hash().toString('hex'),
        lt: BigInt(tx.lt),
      };
    } catch (err) {
      // Not a valid burn event
      return null;
    }
  }

  getLastLt(): bigint {
    return this.lastLt;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
