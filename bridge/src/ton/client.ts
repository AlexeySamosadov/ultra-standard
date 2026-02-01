import {
  TonClient,
  WalletContractV4,
  WalletContractV5R1,
  internal,
  Address,
  Cell,
  beginCell,
  toNano,
  SendMode,
} from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import pino from 'pino';
import { Config } from '../config';

const logger = pino({ name: 'ton-client' });

export interface TonClientConfig {
  endpoint: string;
  apiKey?: string;
  walletMnemonic: string;
  walletVersion: 'v3r2' | 'v4' | 'v5';
}

export interface TransactionResult {
  success: boolean;
  hash?: string;
  error?: string;
}

export class TonClientWrapper {
  private client: TonClient;
  private wallet: WalletContractV4 | WalletContractV5R1 | null = null;
  private keyPair: { publicKey: Buffer; secretKey: Buffer } | null = null;
  private walletAddress: Address | null = null;

  constructor(private config: TonClientConfig) {
    this.client = new TonClient({
      endpoint: config.endpoint,
      apiKey: config.apiKey,
    });
  }

  async initialize(): Promise<void> {
    // Parse mnemonic and get keypair
    const mnemonicArray = this.config.walletMnemonic.split(' ');
    this.keyPair = await mnemonicToPrivateKey(mnemonicArray);

    // Create wallet based on version
    if (this.config.walletVersion === 'v4') {
      this.wallet = WalletContractV4.create({
        workchain: 0,
        publicKey: this.keyPair.publicKey,
      });
    } else if (this.config.walletVersion === 'v5') {
      this.wallet = WalletContractV5R1.create({
        workchain: 0,
        publicKey: this.keyPair.publicKey,
      });
    } else {
      throw new Error(`Unsupported wallet version: ${this.config.walletVersion}`);
    }

    this.walletAddress = this.wallet.address;
    logger.info({ address: this.walletAddress.toString() }, 'TON wallet initialized');
  }

  getClient(): TonClient {
    return this.client;
  }

  getWalletAddress(): Address {
    if (!this.walletAddress) {
      throw new Error('Wallet not initialized');
    }
    return this.walletAddress;
  }

  async getBalance(): Promise<bigint> {
    if (!this.walletAddress) {
      throw new Error('Wallet not initialized');
    }
    return this.client.getBalance(this.walletAddress);
  }

  async getSeqno(): Promise<number> {
    if (!this.wallet || !this.walletAddress) {
      throw new Error('Wallet not initialized');
    }

    const walletContract = this.client.open(this.wallet);
    try {
      return await walletContract.getSeqno();
    } catch {
      return 0; // Wallet not deployed yet
    }
  }

  async sendMessage(
    toAddress: Address,
    amount: bigint,
    body: Cell,
    bounce: boolean = true
  ): Promise<TransactionResult> {
    if (!this.wallet || !this.keyPair) {
      throw new Error('Wallet not initialized');
    }

    try {
      const walletContract = this.client.open(this.wallet);
      const seqno = await this.getSeqno();

      await walletContract.sendTransfer({
        secretKey: this.keyPair.secretKey,
        seqno,
        messages: [
          internal({
            to: toAddress,
            value: amount,
            body,
            bounce,
          }),
        ],
        sendMode: SendMode.PAY_GAS_SEPARATELY,
      });

      // Wait for transaction confirmation
      const confirmed = await this.waitForSeqnoChange(seqno + 1, 60);

      if (confirmed) {
        logger.info(
          { to: toAddress.toString(), amount: amount.toString() },
          'Transaction sent successfully'
        );
        return { success: true };
      } else {
        return { success: false, error: 'Transaction confirmation timeout' };
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      logger.error({ error }, 'Failed to send transaction');
      return { success: false, error };
    }
  }

  private async waitForSeqnoChange(
    expectedSeqno: number,
    timeoutSeconds: number
  ): Promise<boolean> {
    const startTime = Date.now();
    const timeoutMs = timeoutSeconds * 1000;

    while (Date.now() - startTime < timeoutMs) {
      try {
        const currentSeqno = await this.getSeqno();
        if (currentSeqno >= expectedSeqno) {
          return true;
        }
      } catch {
        // Ignore errors and retry
      }
      await this.sleep(1000);
    }

    return false;
  }

  async runGetMethod(
    address: Address,
    method: string,
    args: any[] = []
  ): Promise<any> {
    return this.client.runMethod(address, method, args);
  }

  async getTransactions(
    address: Address,
    options: { limit?: number; lt?: bigint; hash?: Buffer } = {}
  ) {
    return this.client.getTransactions(address, {
      limit: options.limit || 20,
      lt: options.lt?.toString(),
      hash: options.hash?.toString('base64'),
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Helper to build message bodies for bridge contract
export const BridgeOps = {
  MINT_FROM_LIGHTNING: 0xb0,
  BURN_TO_LIGHTNING: 0xb1,
  CONFIRM_WITHDRAWAL: 0xb2,
  UPDATE_FEDERATION: 0xb3,
  EMERGENCY_PAUSE: 0xb4,
  EMERGENCY_UNPAUSE: 0xb5,
  UPDATE_RATE_LIMITS: 0xb6,
  CANCEL_WITHDRAWAL: 0xb7,

  buildMintMessage(
    queryId: bigint,
    paymentHash: Buffer,
    amount: bigint,
    recipient: Address,
    signatures: Buffer
  ): Cell {
    // Build signatures cell
    const signaturesCell = beginCell().storeBuffer(signatures).endCell();

    return beginCell()
      .storeUint(this.MINT_FROM_LIGHTNING, 32)
      .storeUint(queryId, 64)
      .storeUint(BigInt('0x' + paymentHash.toString('hex')), 256)
      .storeCoins(amount)
      .storeAddress(recipient)
      .storeRef(signaturesCell)
      .endCell();
  },

  buildConfirmWithdrawalMessage(
    queryId: bigint,
    withdrawalId: bigint,
    preimage: Buffer,
    signatures: Buffer
  ): Cell {
    const signaturesCell = beginCell().storeBuffer(signatures).endCell();

    return beginCell()
      .storeUint(this.CONFIRM_WITHDRAWAL, 32)
      .storeUint(queryId, 64)
      .storeUint(withdrawalId, 64)
      .storeUint(BigInt('0x' + preimage.toString('hex')), 256)
      .storeRef(signaturesCell)
      .endCell();
  },

  buildBurnMessage(queryId: bigint, amount: bigint, lightningInvoice: string): Cell {
    const invoiceBuffer = Buffer.from(lightningInvoice, 'utf8');
    const invoiceCell = beginCell().storeBuffer(invoiceBuffer).endCell();

    return beginCell()
      .storeUint(this.BURN_TO_LIGHTNING, 32)
      .storeUint(queryId, 64)
      .storeCoins(amount)
      .storeRef(invoiceCell)
      .endCell();
  },

  buildPauseMessage(queryId: bigint): Cell {
    return beginCell()
      .storeUint(this.EMERGENCY_PAUSE, 32)
      .storeUint(queryId, 64)
      .endCell();
  },

  buildUnpauseMessage(queryId: bigint): Cell {
    return beginCell()
      .storeUint(this.EMERGENCY_UNPAUSE, 32)
      .storeUint(queryId, 64)
      .endCell();
  },
};

// Helper for oracle contract operations
export const OracleOps = {
  UPDATE_PRICE: 0x70,
  ADD_ORACLE: 0x71,
  REMOVE_ORACLE: 0x72,
  SET_ADMIN: 0x73,

  buildUpdatePriceMessage(queryId: bigint, priceInCents: bigint): Cell {
    return beginCell()
      .storeUint(this.UPDATE_PRICE, 32)
      .storeUint(queryId, 64)
      .storeUint(priceInCents, 64)
      .endCell();
  },
};
