import { Address, toNano, Cell, beginCell } from '@ton/ton';
import pino from 'pino';
import { TonClientWrapper, BridgeOps } from './client';
import { createHash } from 'crypto';

const logger = pino({ name: 'bridge-contract' });

export interface BridgeStats {
  totalMinted: bigint;
  totalBurned: bigint;
  outstanding: bigint;
}

export interface RateLimits {
  perTx: bigint;
  perHour: bigint;
  perDay: bigint;
}

export interface CurrentVolumes {
  hourly: bigint;
  daily: bigint;
}

export interface FederationConfig {
  threshold: number;
  signersCount: number;
}

export interface WithdrawalStatus {
  sender: string;
  amount: bigint;
  timestamp: number;
  status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'not_found';
}

export class BridgeContract {
  private bridgeAddress: Address;

  constructor(
    private tonClient: TonClientWrapper,
    bridgeAddressString: string
  ) {
    this.bridgeAddress = Address.parse(bridgeAddressString);
  }

  // ===== READ METHODS (Getters) =====

  async getBridgeStats(): Promise<BridgeStats> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_bridge_stats');

    return {
      totalMinted: result.stack.readBigNumber(),
      totalBurned: result.stack.readBigNumber(),
      outstanding: result.stack.readBigNumber(),
    };
  }

  async getRateLimits(): Promise<RateLimits> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_rate_limits');

    return {
      perTx: result.stack.readBigNumber(),
      perHour: result.stack.readBigNumber(),
      perDay: result.stack.readBigNumber(),
    };
  }

  async getCurrentVolumes(): Promise<CurrentVolumes> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_current_volumes');

    return {
      hourly: result.stack.readBigNumber(),
      daily: result.stack.readBigNumber(),
    };
  }

  async getFederationConfig(): Promise<FederationConfig> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_federation_config');

    return {
      threshold: result.stack.readNumber(),
      signersCount: result.stack.readNumber(),
    };
  }

  async isPaused(): Promise<boolean> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'is_paused');
    return result.stack.readNumber() === 1;
  }

  async getWithdrawal(withdrawalId: bigint): Promise<WithdrawalStatus> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_withdrawal', [
      { type: 'int', value: withdrawalId },
    ]);

    const statusCode = result.stack.readNumber();

    if (statusCode === -1) {
      return {
        sender: '',
        amount: 0n,
        timestamp: 0,
        status: 'not_found',
      };
    }

    // Read sender address
    const senderCell = result.stack.readCell();
    const senderSlice = senderCell.beginParse();
    const sender = senderSlice.loadAddress();

    const amount = result.stack.readBigNumber();
    const timestamp = result.stack.readNumber();

    const statusMap: Record<number, WithdrawalStatus['status']> = {
      0: 'pending',
      1: 'processing',
      2: 'completed',
      3: 'cancelled',
    };

    return {
      sender: sender?.toString() || '',
      amount,
      timestamp,
      status: statusMap[statusCode] || 'not_found',
    };
  }

  async isPaymentProcessed(paymentHash: Buffer): Promise<boolean> {
    const hashBigInt = BigInt('0x' + paymentHash.toString('hex'));
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'is_payment_processed', [
      { type: 'int', value: hashBigInt },
    ]);
    return result.stack.readNumber() === 1;
  }

  async getNonce(): Promise<bigint> {
    const result = await this.tonClient.runGetMethod(this.bridgeAddress, 'get_nonce');
    return result.stack.readBigNumber();
  }

  // ===== WRITE METHODS =====

  async mintFromLightning(
    paymentHash: Buffer,
    amountSats: bigint,
    recipientAddress: string,
    signatures: Buffer
  ): Promise<boolean> {
    // Check if already processed
    const alreadyProcessed = await this.isPaymentProcessed(paymentHash);
    if (alreadyProcessed) {
      logger.warn({ paymentHash: paymentHash.toString('hex') }, 'Payment already processed');
      return false;
    }

    const recipient = Address.parse(recipientAddress);
    const queryId = BigInt(Date.now());

    const message = BridgeOps.buildMintMessage(
      queryId,
      paymentHash,
      amountSats, // Amount in satoshis (nano-uBTC)
      recipient,
      signatures
    );

    logger.info(
      {
        paymentHash: paymentHash.toString('hex'),
        amount: amountSats.toString(),
        recipient: recipientAddress,
      },
      'Submitting mint transaction'
    );

    const result = await this.tonClient.sendMessage(
      this.bridgeAddress,
      toNano('0.05'), // Gas
      message
    );

    return result.success;
  }

  async confirmWithdrawal(
    withdrawalId: bigint,
    preimage: Buffer,
    signatures: Buffer
  ): Promise<boolean> {
    const queryId = BigInt(Date.now());

    const message = BridgeOps.buildConfirmWithdrawalMessage(
      queryId,
      withdrawalId,
      preimage,
      signatures
    );

    logger.info(
      {
        withdrawalId: withdrawalId.toString(),
        preimage: preimage.toString('hex'),
      },
      'Confirming withdrawal on TON'
    );

    const result = await this.tonClient.sendMessage(
      this.bridgeAddress,
      toNano('0.02'), // Gas
      message
    );

    return result.success;
  }

  async emergencyPause(): Promise<boolean> {
    const queryId = BigInt(Date.now());
    const message = BridgeOps.buildPauseMessage(queryId);

    logger.warn('Initiating emergency pause');

    const result = await this.tonClient.sendMessage(
      this.bridgeAddress,
      toNano('0.01'),
      message
    );

    return result.success;
  }

  async emergencyUnpause(): Promise<boolean> {
    const queryId = BigInt(Date.now());
    const message = BridgeOps.buildUnpauseMessage(queryId);

    logger.info('Initiating unpause');

    const result = await this.tonClient.sendMessage(
      this.bridgeAddress,
      toNano('0.01'),
      message
    );

    return result.success;
  }

  // ===== HELPER METHODS =====

  // Build the message hash that MPC signers need to sign for minting
  buildMintMessageHash(
    paymentHash: Buffer,
    amount: bigint,
    recipientAddress: string,
    nonce: bigint
  ): Buffer {
    const recipient = Address.parse(recipientAddress);

    // Match contract's expected format:
    // "MINT" | payment_hash | amount | recipient_hash | nonce
    const recipientCell = beginCell().storeAddress(recipient).endCell();
    const recipientHash = recipientCell.hash();

    const messageCell = beginCell()
      .storeUint(0x4d494e54, 32) // "MINT" in ASCII
      .storeUint(BigInt('0x' + paymentHash.toString('hex')), 256)
      .storeCoins(amount)
      .storeUint(BigInt('0x' + recipientHash.toString('hex')), 256)
      .storeUint(nonce, 64)
      .endCell();

    return messageCell.hash();
  }

  // Build the message hash for confirming a withdrawal
  buildConfirmMessageHash(withdrawalId: bigint, preimage: Buffer, amount: bigint): Buffer {
    const messageCell = beginCell()
      .storeUint(0x434f4e46, 32) // "CONF" in ASCII
      .storeUint(withdrawalId, 64)
      .storeUint(BigInt('0x' + preimage.toString('hex')), 256)
      .storeCoins(amount)
      .endCell();

    return messageCell.hash();
  }

  getAddress(): Address {
    return this.bridgeAddress;
  }
}
