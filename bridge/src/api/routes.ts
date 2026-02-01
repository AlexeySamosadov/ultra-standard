import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import pino from 'pino';
import { InvoiceManager } from '../lnd/invoice';
import { PaymentManager } from '../lnd/payment';
import { BridgeContract } from '../ton/bridge';
import { OracleUpdater } from '../oracle/updater';
import { MpcCoordinator } from '../mpc/coordinator';
import { Config } from '../config';

const logger = pino({ name: 'api-routes' });

// Request validation schemas
const DepositRequestSchema = z.object({
  amountSats: z.number().int().positive().max(100_000_000), // Max 1 BTC
  tonAddress: z.string().regex(/^(EQ|UQ)[A-Za-z0-9_-]{46}$/, 'Invalid TON address'),
});

const WithdrawRequestSchema = z.object({
  lightningInvoice: z.string().min(100).startsWith('ln'),
});

const PaymentHashSchema = z.object({
  paymentHash: z.string().length(64).regex(/^[0-9a-fA-F]+$/),
});

// Middleware for admin authentication
function adminAuth(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const apiKey = req.headers['x-api-key'];

    if (!config.security.adminApiKey) {
      // No admin key configured, allow access
      return next();
    }

    if (apiKey !== config.security.adminApiKey) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    next();
  };
}

// Validation middleware factory
function validate<T extends z.ZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = schema.parse({ ...req.body, ...req.params });
      req.body = data;
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          error: 'Validation failed',
          details: err.errors,
        });
      }
      next(err);
    }
  };
}

export function createRoutes(
  config: Config,
  invoiceManager: InvoiceManager,
  paymentManager: PaymentManager,
  bridgeContract: BridgeContract,
  oracleUpdater: OracleUpdater,
  mpcCoordinator: MpcCoordinator
): Router {
  const router = Router();

  // ===== DEPOSIT ENDPOINTS =====

  /**
   * POST /deposit
   * Create a Lightning invoice for depositing BTC
   */
  router.post('/deposit', validate(DepositRequestSchema), async (req: Request, res: Response) => {
    try {
      const { amountSats, tonAddress } = req.body;

      // Check rate limits
      const limits = await bridgeContract.getRateLimits();
      if (BigInt(amountSats) > limits.perTx) {
        return res.status(400).json({
          error: 'Amount exceeds per-transaction limit',
          maxAmount: limits.perTx.toString(),
        });
      }

      // Check if bridge is paused
      const isPaused = await bridgeContract.isPaused();
      if (isPaused) {
        return res.status(503).json({
          error: 'Bridge is temporarily paused',
        });
      }

      // Create invoice
      const invoice = await invoiceManager.createDepositInvoice({
        amountSats: BigInt(amountSats),
        tonAddress,
      });

      logger.info(
        { paymentHash: invoice.paymentHash, amountSats, tonAddress },
        'Created deposit invoice'
      );

      res.json({
        success: true,
        invoice: {
          paymentRequest: invoice.paymentRequest,
          paymentHash: invoice.paymentHash,
          amountSats: amountSats,
          tonAddress: invoice.tonAddress,
          expiresAt: new Date(invoice.createdAt.getTime() + invoice.expiry * 1000).toISOString(),
        },
      });
    } catch (err) {
      logger.error({ err }, 'Failed to create deposit invoice');
      res.status(500).json({ error: 'Failed to create invoice' });
    }
  });

  // ===== WITHDRAWAL ENDPOINTS =====

  /**
   * POST /withdraw
   * Initiate a withdrawal to Lightning Network
   * Note: The actual uBTC burn happens on-chain, this endpoint just validates the invoice
   */
  router.post('/withdraw', validate(WithdrawRequestSchema), async (req: Request, res: Response) => {
    try {
      const { lightningInvoice } = req.body;

      // Check if bridge is paused
      const isPaused = await bridgeContract.isPaused();
      if (isPaused) {
        return res.status(503).json({
          error: 'Bridge is temporarily paused',
        });
      }

      // Validate invoice
      // Note: In production, the withdrawal is initiated on-chain via burn_to_lightning
      // This endpoint provides validation and information

      // Check if we have enough liquidity
      const liquidity = await paymentManager.getLiquidity();

      res.json({
        success: true,
        message: 'To withdraw, burn uBTC on TON with this Lightning invoice',
        invoice: lightningInvoice,
        availableLiquidity: liquidity.outbound.toString(),
        instructions: 'Call burn_to_lightning on the bridge contract with your Lightning invoice',
      });
    } catch (err) {
      logger.error({ err }, 'Withdrawal validation failed');
      res.status(500).json({ error: 'Failed to validate withdrawal' });
    }
  });

  // ===== STATUS ENDPOINTS =====

  /**
   * GET /status/:paymentHash
   * Check the status of a deposit or withdrawal
   */
  router.get(
    '/status/:paymentHash',
    validate(PaymentHashSchema),
    async (req: Request, res: Response) => {
      try {
        const { paymentHash } = req.params;

        // Check if it's a deposit (Lightning invoice)
        const depositStatus = await invoiceManager.lookupDepositStatus(paymentHash);

        // Check if payment was processed on TON
        const processedOnTon = await bridgeContract.isPaymentProcessed(
          Buffer.from(paymentHash, 'hex')
        );

        res.json({
          paymentHash,
          lightning: {
            status: depositStatus.status,
            deposit: depositStatus.deposit
              ? {
                  amountSats: depositStatus.deposit.amountSats.toString(),
                  tonAddress: depositStatus.deposit.tonAddress,
                  createdAt: depositStatus.deposit.createdAt.toISOString(),
                }
              : null,
          },
          ton: {
            processed: processedOnTon,
          },
        });
      } catch (err) {
        logger.error({ err }, 'Failed to get status');
        res.status(500).json({ error: 'Failed to get status' });
      }
    }
  );

  /**
   * GET /withdrawal/:withdrawalId
   * Check the status of a withdrawal by ID
   */
  router.get('/withdrawal/:withdrawalId', async (req: Request, res: Response) => {
    try {
      const withdrawalId = BigInt(req.params.withdrawalId);

      const status = await bridgeContract.getWithdrawal(withdrawalId);

      // Also check local payment status
      const localStatus = paymentManager.getWithdrawalStatus(withdrawalId);

      res.json({
        withdrawalId: withdrawalId.toString(),
        onChain: {
          sender: status.sender,
          amount: status.amount.toString(),
          timestamp: status.timestamp,
          status: status.status,
        },
        lightning: localStatus
          ? {
              status: localStatus.status,
              retries: localStatus.retries,
              lastError: localStatus.lastError,
            }
          : null,
      });
    } catch (err) {
      logger.error({ err }, 'Failed to get withdrawal status');
      res.status(500).json({ error: 'Failed to get withdrawal status' });
    }
  });

  // ===== PRICE ENDPOINTS =====

  /**
   * GET /price
   * Get current BTC/USD price from oracle
   */
  router.get('/price', async (_req: Request, res: Response) => {
    try {
      const price = await oracleUpdater.getCurrentPrice();

      res.json({
        price: price.price,
        priceInCents: price.priceInCents.toString(),
        isValid: price.isValid,
        ageSeconds: price.age,
        lastUpdate: new Date(Date.now() - price.age * 1000).toISOString(),
      });
    } catch (err) {
      logger.error({ err }, 'Failed to get price');
      res.status(500).json({ error: 'Failed to get price' });
    }
  });

  // ===== BRIDGE INFO ENDPOINTS =====

  /**
   * GET /bridge/stats
   * Get bridge statistics
   */
  router.get('/bridge/stats', async (_req: Request, res: Response) => {
    try {
      const stats = await bridgeContract.getBridgeStats();
      const limits = await bridgeContract.getRateLimits();
      const volumes = await bridgeContract.getCurrentVolumes();
      const federation = await bridgeContract.getFederationConfig();
      const isPaused = await bridgeContract.isPaused();

      res.json({
        totals: {
          minted: stats.totalMinted.toString(),
          burned: stats.totalBurned.toString(),
          outstanding: stats.outstanding.toString(),
        },
        rateLimits: {
          perTx: limits.perTx.toString(),
          perHour: limits.perHour.toString(),
          perDay: limits.perDay.toString(),
        },
        currentVolumes: {
          hourly: volumes.hourly.toString(),
          daily: volumes.daily.toString(),
        },
        federation: {
          threshold: federation.threshold,
          signersCount: federation.signersCount,
        },
        isPaused,
      });
    } catch (err) {
      logger.error({ err }, 'Failed to get bridge stats');
      res.status(500).json({ error: 'Failed to get bridge stats' });
    }
  });

  /**
   * GET /bridge/health
   * Health check for the bridge services
   */
  router.get('/bridge/health', async (_req: Request, res: Response) => {
    try {
      const mpcHealth = await mpcCoordinator.healthCheck();
      const bridgePaused = await bridgeContract.isPaused();
      const oracleStatus = await oracleUpdater.getCurrentPrice();

      const isHealthy =
        mpcHealth.healthy && !bridgePaused && oracleStatus.isValid;

      res.status(isHealthy ? 200 : 503).json({
        healthy: isHealthy,
        services: {
          mpc: {
            healthy: mpcHealth.healthy,
            reachable: mpcHealth.reachable,
            required: mpcHealth.required,
          },
          bridge: {
            paused: bridgePaused,
          },
          oracle: {
            valid: oracleStatus.isValid,
            age: oracleStatus.age,
          },
        },
      });
    } catch (err) {
      logger.error({ err }, 'Health check failed');
      res.status(503).json({
        healthy: false,
        error: 'Health check failed',
      });
    }
  });

  // ===== ADMIN ENDPOINTS =====

  /**
   * POST /admin/pause
   * Emergency pause the bridge (admin only)
   */
  router.post('/admin/pause', adminAuth(config), async (_req: Request, res: Response) => {
    try {
      const success = await bridgeContract.emergencyPause();

      if (success) {
        logger.warn('Bridge paused by admin');
        res.json({ success: true, message: 'Bridge paused' });
      } else {
        res.status(500).json({ error: 'Failed to pause bridge' });
      }
    } catch (err) {
      logger.error({ err }, 'Failed to pause bridge');
      res.status(500).json({ error: 'Failed to pause bridge' });
    }
  });

  /**
   * POST /admin/unpause
   * Unpause the bridge (admin only)
   */
  router.post('/admin/unpause', adminAuth(config), async (_req: Request, res: Response) => {
    try {
      const success = await bridgeContract.emergencyUnpause();

      if (success) {
        logger.info('Bridge unpaused by admin');
        res.json({ success: true, message: 'Bridge unpaused' });
      } else {
        res.status(500).json({ error: 'Failed to unpause bridge' });
      }
    } catch (err) {
      logger.error({ err }, 'Failed to unpause bridge');
      res.status(500).json({ error: 'Failed to unpause bridge' });
    }
  });

  /**
   * POST /admin/price/update
   * Force price update (admin only)
   */
  router.post('/admin/price/update', adminAuth(config), async (_req: Request, res: Response) => {
    try {
      const price = await oracleUpdater.forceUpdate();

      res.json({
        success: true,
        price: price.price,
        priceInCents: price.priceInCents.toString(),
        sources: price.sources.map((s) => s.source),
      });
    } catch (err) {
      logger.error({ err }, 'Failed to force price update');
      res.status(500).json({ error: 'Failed to update price' });
    }
  });

  return router;
}
