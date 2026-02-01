import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import pino from 'pino';
import { Config } from '../config';
import { createRoutes } from './routes';
import { InvoiceManager } from '../lnd/invoice';
import { PaymentManager } from '../lnd/payment';
import { BridgeContract } from '../ton/bridge';
import { OracleUpdater } from '../oracle/updater';
import { MpcCoordinator } from '../mpc/coordinator';

const logger = pino({ name: 'api-server' });

export interface ServerDependencies {
  config: Config;
  invoiceManager: InvoiceManager;
  paymentManager: PaymentManager;
  bridgeContract: BridgeContract;
  oracleUpdater: OracleUpdater;
  mpcCoordinator: MpcCoordinator;
}

export class ApiServer {
  private app: Express;
  private server: any;

  constructor(private deps: ServerDependencies) {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // CORS
    this.app.use(
      cors({
        origin: this.deps.config.security.corsOrigins,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
      })
    );

    // JSON body parser
    this.app.use(express.json({ limit: '1mb' }));

    // Request logging
    this.app.use((req: Request, _res: Response, next: NextFunction) => {
      logger.info(
        {
          method: req.method,
          url: req.url,
          ip: req.ip,
        },
        'Incoming request'
      );
      next();
    });
  }

  private setupRoutes(): void {
    // Health check (no auth required)
    this.app.get('/health', (_req: Request, res: Response) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // API routes
    const routes = createRoutes(
      this.deps.config,
      this.deps.invoiceManager,
      this.deps.paymentManager,
      this.deps.bridgeContract,
      this.deps.oracleUpdater,
      this.deps.mpcCoordinator
    );

    this.app.use('/api/v1', routes);

    // 404 handler
    this.app.use((_req: Request, res: Response) => {
      res.status(404).json({ error: 'Not found' });
    });
  }

  private setupErrorHandling(): void {
    // Error handler
    this.app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
      logger.error({ err }, 'Unhandled error');

      if (this.deps.config.nodeEnv === 'development') {
        res.status(500).json({
          error: 'Internal server error',
          message: err.message,
          stack: err.stack,
        });
      } else {
        res.status(500).json({ error: 'Internal server error' });
      }
    });
  }

  async start(): Promise<void> {
    const port = this.deps.config.port;

    return new Promise((resolve) => {
      this.server = this.app.listen(port, () => {
        logger.info({ port }, 'API server started');
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (this.server) {
      return new Promise((resolve) => {
        this.server.close(() => {
          logger.info('API server stopped');
          resolve();
        });
      });
    }
  }

  getApp(): Express {
    return this.app;
  }
}
