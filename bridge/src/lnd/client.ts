import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter } from 'events';
import pino from 'pino';

const logger = pino({ name: 'lnd-client' });

export interface LndConfig {
  host: string;
  macaroonPath: string;
  tlsCertPath: string;
}

export interface Invoice {
  paymentHash: Buffer;
  paymentRequest: string;
  rHash: string;
  value: bigint;
  memo: string;
  expiry: number;
  state: 'OPEN' | 'SETTLED' | 'CANCELED' | 'ACCEPTED';
  settleDate?: number;
  amtPaidSat?: bigint;
}

export interface Payment {
  paymentHash: string;
  paymentPreimage: string;
  valueSat: bigint;
  feeSat: bigint;
  status: 'UNKNOWN' | 'IN_FLIGHT' | 'SUCCEEDED' | 'FAILED';
  failureReason?: string;
}

export interface ChannelBalance {
  localBalance: bigint;
  remoteBalance: bigint;
  pendingOpenLocalBalance: bigint;
  pendingOpenRemoteBalance: bigint;
}

export class LndClient extends EventEmitter {
  private lightning: any;
  private invoices: any;
  private router: any;
  private isConnected = false;

  constructor(private config: LndConfig) {
    super();
  }

  async connect(): Promise<void> {
    const loaderOptions = {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    };

    // Load proto files
    const lightningDescriptor = await protoLoader.load(
      path.join(__dirname, '../../proto/lightning.proto'),
      loaderOptions
    );
    const invoicesDescriptor = await protoLoader.load(
      path.join(__dirname, '../../proto/invoices.proto'),
      loaderOptions
    );
    const routerDescriptor = await protoLoader.load(
      path.join(__dirname, '../../proto/router.proto'),
      loaderOptions
    );

    const lnrpcProto = grpc.loadPackageDefinition(lightningDescriptor) as any;
    const invoicesProto = grpc.loadPackageDefinition(invoicesDescriptor) as any;
    const routerProto = grpc.loadPackageDefinition(routerDescriptor) as any;

    // Read credentials
    const tlsCert = fs.readFileSync(this.config.tlsCertPath);
    const macaroon = fs.readFileSync(this.config.macaroonPath).toString('hex');

    const metadata = new grpc.Metadata();
    metadata.add('macaroon', macaroon);

    const macaroonCreds = grpc.credentials.createFromMetadataGenerator((_, callback) => {
      callback(null, metadata);
    });

    const sslCreds = grpc.credentials.createSsl(tlsCert);
    const credentials = grpc.credentials.combineChannelCredentials(sslCreds, macaroonCreds);

    // Create clients
    this.lightning = new lnrpcProto.lnrpc.Lightning(this.config.host, credentials);
    this.invoices = new invoicesProto.invoicesrpc.Invoices(this.config.host, credentials);
    this.router = new routerProto.routerrpc.Router(this.config.host, credentials);

    // Test connection
    await this.getInfo();
    this.isConnected = true;
    logger.info('Connected to LND');
  }

  async getInfo(): Promise<{ identityPubkey: string; alias: string; syncedToChain: boolean }> {
    return new Promise((resolve, reject) => {
      this.lightning.getInfo({}, (err: Error, response: any) => {
        if (err) return reject(err);
        resolve({
          identityPubkey: response.identity_pubkey,
          alias: response.alias,
          syncedToChain: response.synced_to_chain,
        });
      });
    });
  }

  async getChannelBalance(): Promise<ChannelBalance> {
    return new Promise((resolve, reject) => {
      this.lightning.channelBalance({}, (err: Error, response: any) => {
        if (err) return reject(err);
        resolve({
          localBalance: BigInt(response.local_balance?.sat || 0),
          remoteBalance: BigInt(response.remote_balance?.sat || 0),
          pendingOpenLocalBalance: BigInt(response.pending_open_local_balance?.sat || 0),
          pendingOpenRemoteBalance: BigInt(response.pending_open_remote_balance?.sat || 0),
        });
      });
    });
  }

  async addInvoice(
    amountSats: bigint,
    memo: string,
    expiry: number = 3600
  ): Promise<{ paymentRequest: string; rHash: Buffer; paymentAddr: Buffer }> {
    return new Promise((resolve, reject) => {
      this.lightning.addInvoice(
        {
          value: amountSats.toString(),
          memo,
          expiry,
        },
        (err: Error, response: any) => {
          if (err) return reject(err);
          resolve({
            paymentRequest: response.payment_request,
            rHash: Buffer.from(response.r_hash, 'base64'),
            paymentAddr: Buffer.from(response.payment_addr, 'base64'),
          });
        }
      );
    });
  }

  async lookupInvoice(rHash: Buffer): Promise<Invoice> {
    return new Promise((resolve, reject) => {
      this.lightning.lookupInvoice(
        {
          r_hash: rHash,
        },
        (err: Error, response: any) => {
          if (err) return reject(err);
          resolve(this.parseInvoice(response));
        }
      );
    });
  }

  async decodePayReq(paymentRequest: string): Promise<{
    destination: string;
    numSatoshis: bigint;
    paymentHash: string;
    description: string;
    expiry: number;
  }> {
    return new Promise((resolve, reject) => {
      this.lightning.decodePayReq(
        {
          pay_req: paymentRequest,
        },
        (err: Error, response: any) => {
          if (err) return reject(err);
          resolve({
            destination: response.destination,
            numSatoshis: BigInt(response.num_satoshis),
            paymentHash: response.payment_hash,
            description: response.description,
            expiry: parseInt(response.expiry, 10),
          });
        }
      );
    });
  }

  async sendPayment(
    paymentRequest: string,
    feeLimitSat: bigint,
    timeoutSeconds: number = 60
  ): Promise<Payment> {
    return new Promise((resolve, reject) => {
      const call = this.router.sendPaymentV2({
        payment_request: paymentRequest,
        fee_limit_sat: feeLimitSat.toString(),
        timeout_seconds: timeoutSeconds,
        no_inflight_updates: true,
      });

      call.on('data', (response: any) => {
        if (response.status === 'SUCCEEDED') {
          resolve({
            paymentHash: response.payment_hash,
            paymentPreimage: response.payment_preimage,
            valueSat: BigInt(response.value_sat),
            feeSat: BigInt(response.fee_sat),
            status: 'SUCCEEDED',
          });
        } else if (response.status === 'FAILED') {
          resolve({
            paymentHash: response.payment_hash,
            paymentPreimage: '',
            valueSat: BigInt(0),
            feeSat: BigInt(0),
            status: 'FAILED',
            failureReason: response.failure_reason,
          });
        }
      });

      call.on('error', (err: Error) => {
        reject(err);
      });
    });
  }

  subscribeInvoices(addIndex: number = 0): void {
    const call = this.lightning.subscribeInvoices({
      add_index: addIndex,
    });

    call.on('data', (invoice: any) => {
      const parsed = this.parseInvoice(invoice);
      this.emit('invoice', parsed);

      if (parsed.state === 'SETTLED') {
        this.emit('invoice_settled', parsed);
      }
    });

    call.on('error', (err: Error) => {
      logger.error({ err }, 'Invoice subscription error');
      this.emit('subscription_error', err);

      // Reconnect after 5 seconds
      if (this.isConnected) {
        setTimeout(() => this.subscribeInvoices(addIndex), 5000);
      }
    });

    call.on('end', () => {
      logger.info('Invoice subscription ended');
      if (this.isConnected) {
        setTimeout(() => this.subscribeInvoices(addIndex), 5000);
      }
    });
  }

  private parseInvoice(response: any): Invoice {
    return {
      paymentHash: Buffer.from(response.r_hash, 'base64'),
      paymentRequest: response.payment_request,
      rHash: Buffer.from(response.r_hash, 'base64').toString('hex'),
      value: BigInt(response.value),
      memo: response.memo,
      expiry: parseInt(response.expiry, 10),
      state: response.state as Invoice['state'],
      settleDate: response.settle_date ? parseInt(response.settle_date, 10) : undefined,
      amtPaidSat: response.amt_paid_sat ? BigInt(response.amt_paid_sat) : undefined,
    };
  }

  async disconnect(): Promise<void> {
    this.isConnected = false;
    this.removeAllListeners();
    logger.info('Disconnected from LND');
  }
}
