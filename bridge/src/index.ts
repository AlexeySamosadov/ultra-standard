import pino from 'pino';
import { config } from './config';
import { LndClient } from './lnd/client';
import { InvoiceManager, SettledDeposit } from './lnd/invoice';
import { PaymentManager, WithdrawalResult } from './lnd/payment';
import { TonClientWrapper } from './ton/client';
import { BridgeContract } from './ton/bridge';
import { TonWatcher, BurnEvent } from './ton/watcher';
import { OracleUpdater } from './oracle/updater';
import { MpcCoordinator } from './mpc/coordinator';
import { ApiServer } from './api/server';

const logger = pino({
  name: 'bridge',
  level: config.logLevel,
  transport:
    config.nodeEnv === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
          },
        }
      : undefined,
});

class BridgeOrchestrator {
  private lndClient: LndClient;
  private invoiceManager: InvoiceManager;
  private paymentManager: PaymentManager;
  private tonClient: TonClientWrapper;
  private bridgeContract: BridgeContract;
  private tonWatcher: TonWatcher;
  private oracleUpdater: OracleUpdater;
  private mpcCoordinator: MpcCoordinator;
  private apiServer: ApiServer;
  private isShuttingDown = false;

  constructor() {
    // Initialize LND
    this.lndClient = new LndClient({
      host: config.lnd.host,
      macaroonPath: config.lnd.macaroonPath,
      tlsCertPath: config.lnd.tlsCertPath,
    });

    this.invoiceManager = new InvoiceManager(this.lndClient);
    this.paymentManager = new PaymentManager(this.lndClient);

    // Initialize TON
    this.tonClient = new TonClientWrapper({
      endpoint: config.ton.endpoint,
      apiKey: config.ton.apiKey,
      walletMnemonic: config.ton.walletMnemonic,
      walletVersion: config.ton.walletVersion,
    });

    this.bridgeContract = new BridgeContract(this.tonClient, config.ton.bridgeAddress);

    this.tonWatcher = new TonWatcher(this.tonClient, config.ton.bridgeAddress);

    // Initialize Oracle
    this.oracleUpdater = new OracleUpdater(
      this.tonClient,
      config.ton.oracleAddress,
      config.oracle.sources,
      config.oracle.updateInterval
    );

    // Initialize MPC
    this.mpcCoordinator = new MpcCoordinator(
      config.mpc.parties,
      config.mpc.threshold,
      config.mpc.signatureTimeout
    );

    // Initialize API
    this.apiServer = new ApiServer({
      config,
      invoiceManager: this.invoiceManager,
      paymentManager: this.paymentManager,
      bridgeContract: this.bridgeContract,
      oracleUpdater: this.oracleUpdater,
      mpcCoordinator: this.mpcCoordinator,
    });
  }

  async start(): Promise<void> {
    logger.info('Starting Lightning-TON Bridge...');

    try {
      // Connect to LND
      logger.info('Connecting to LND...');
      await this.lndClient.connect();

      // Initialize TON client
      logger.info('Initializing TON client...');
      await this.tonClient.initialize();

      // Verify bridge contract
      const bridgeStats = await this.bridgeContract.getBridgeStats();
      logger.info(
        {
          bridgeAddress: this.bridgeContract.getAddress().toString(),
          totalMinted: bridgeStats.totalMinted.toString(),
          totalBurned: bridgeStats.totalBurned.toString(),
        },
        'Bridge contract verified'
      );

      // Setup event handlers
      this.setupEventHandlers();

      // Start watching for invoices
      this.invoiceManager.startWatching();

      // Start watching TON transactions
      await this.tonWatcher.start();

      // Start oracle updater
      await this.oracleUpdater.start();

      // Start API server
      await this.apiServer.start();

      logger.info(
        {
          port: config.port,
          tonEndpoint: config.ton.endpoint,
          lndHost: config.lnd.host,
        },
        'Bridge started successfully'
      );

      // Setup graceful shutdown
      this.setupShutdownHandlers();
    } catch (err) {
      logger.fatal({ err }, 'Failed to start bridge');
      process.exit(1);
    }
  }

  private setupEventHandlers(): void {
    // Handle settled deposits
    this.invoiceManager.on('deposit_settled', async (deposit: SettledDeposit) => {
      await this.handleDeposit(deposit);
    });

    // Handle burn events from TON
    this.tonWatcher.on('burn', async (burn: BurnEvent) => {
      await this.handleWithdrawal(burn);
    });

    // Handle completed withdrawals
    this.paymentManager.on('withdrawal_completed', async (result: WithdrawalResult) => {
      await this.confirmWithdrawalOnTon(result);
    });

    // Handle failed withdrawals
    this.paymentManager.on('withdrawal_failed', (result: WithdrawalResult) => {
      logger.error(
        { withdrawalId: result.withdrawalId.toString(), error: result.error },
        'Withdrawal failed permanently'
      );
      // In production: alert monitoring, notify user, schedule refund
    });

    // Handle watcher errors
    this.tonWatcher.on('error', (err: Error) => {
      logger.error({ err }, 'TON watcher error');
    });

    // Handle oracle price updates
    this.oracleUpdater.on('price_updated', (price: any) => {
      logger.debug({ price: price.price }, 'Oracle price updated');
    });

    this.oracleUpdater.on('deviation_warning', (data: any) => {
      logger.warn(data, 'Oracle price deviation too high');
    });
  }

  private async handleDeposit(deposit: SettledDeposit): Promise<void> {
    logger.info(
      {
        paymentHash: deposit.paymentHash.toString('hex'),
        amountSats: deposit.amountSats.toString(),
        tonAddress: deposit.tonAddress,
      },
      'Processing deposit'
    );

    try {
      // Get current nonce for message signing
      const nonce = await this.bridgeContract.getNonce();

      // Build message hash for MPC signing
      const messageHash = this.bridgeContract.buildMintMessageHash(
        deposit.paymentHash,
        deposit.amountSats,
        deposit.tonAddress,
        nonce
      );

      // Request MPC signatures
      const sigResult = await this.mpcCoordinator.requestSignatures({
        type: 'MINT',
        messageHash,
      });

      // Submit mint transaction to TON
      const success = await this.bridgeContract.mintFromLightning(
        deposit.paymentHash,
        deposit.amountSats,
        deposit.tonAddress,
        sigResult.signatures
      );

      if (success) {
        logger.info(
          {
            paymentHash: deposit.paymentHash.toString('hex'),
            tonAddress: deposit.tonAddress,
          },
          'Deposit processed successfully'
        );
      } else {
        logger.error(
          { paymentHash: deposit.paymentHash.toString('hex') },
          'Failed to submit mint transaction'
        );
      }
    } catch (err) {
      logger.error({ err, paymentHash: deposit.paymentHash.toString('hex') }, 'Deposit processing failed');
    }
  }

  private async handleWithdrawal(burn: BurnEvent): Promise<void> {
    logger.info(
      {
        withdrawalId: burn.withdrawalId.toString(),
        sender: burn.sender.toString(),
        amountSats: burn.amount.toString(),
      },
      'Processing withdrawal'
    );

    try {
      // Check if we can pay
      const canPay = await this.paymentManager.canPay(burn.amount);
      if (!canPay) {
        logger.warn(
          { withdrawalId: burn.withdrawalId.toString(), amount: burn.amount.toString() },
          'Insufficient liquidity for withdrawal'
        );
        // In production: queue for later, notify user
        return;
      }

      // Calculate max fee (1% of amount)
      const maxFeeSats = burn.amount / 100n || 1n;

      // Process the Lightning payment
      await this.paymentManager.processWithdrawal({
        withdrawalId: burn.withdrawalId,
        lightningInvoice: burn.lightningInvoice,
        amountSats: burn.amount,
        maxFeeSats,
      });
    } catch (err) {
      logger.error(
        { err, withdrawalId: burn.withdrawalId.toString() },
        'Withdrawal processing failed'
      );
    }
  }

  private async confirmWithdrawalOnTon(result: WithdrawalResult): Promise<void> {
    if (!result.success || !result.preimage) {
      return;
    }

    logger.info(
      {
        withdrawalId: result.withdrawalId.toString(),
        paymentHash: result.paymentHash,
      },
      'Confirming withdrawal on TON'
    );

    try {
      // Get withdrawal amount from contract
      const withdrawal = await this.bridgeContract.getWithdrawal(result.withdrawalId);

      // Build confirmation message hash
      const messageHash = this.bridgeContract.buildConfirmMessageHash(
        result.withdrawalId,
        result.preimage,
        withdrawal.amount
      );

      // Get MPC signatures
      const sigResult = await this.mpcCoordinator.requestSignatures({
        type: 'CONFIRM',
        messageHash,
      });

      // Submit confirmation to TON
      const success = await this.bridgeContract.confirmWithdrawal(
        result.withdrawalId,
        result.preimage,
        sigResult.signatures
      );

      if (success) {
        logger.info(
          { withdrawalId: result.withdrawalId.toString() },
          'Withdrawal confirmed on TON'
        );
      } else {
        logger.error(
          { withdrawalId: result.withdrawalId.toString() },
          'Failed to confirm withdrawal on TON'
        );
      }
    } catch (err) {
      logger.error(
        { err, withdrawalId: result.withdrawalId.toString() },
        'Withdrawal confirmation failed'
      );
    }
  }

  private setupShutdownHandlers(): void {
    const shutdown = async (signal: string) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      logger.info({ signal }, 'Shutting down...');

      try {
        await this.apiServer.stop();
        await this.oracleUpdater.stop();
        await this.tonWatcher.stop();
        await this.lndClient.disconnect();

        logger.info('Shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error during shutdown');
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  }
}

// Main entry point
const bridge = new BridgeOrchestrator();
bridge.start().catch((err) => {
  logger.fatal({ err }, 'Fatal error');
  process.exit(1);
});
