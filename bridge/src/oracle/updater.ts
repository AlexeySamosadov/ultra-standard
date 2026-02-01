import { Address, toNano } from '@ton/ton';
import { EventEmitter } from 'events';
import pino from 'pino';
import { TonClientWrapper, OracleOps } from '../ton/client';
import { PriceFetcher, AggregatedPrice } from './price-fetcher';

const logger = pino({ name: 'oracle-updater' });

export interface OracleStatus {
  currentPrice: bigint;
  lastUpdate: number;
  activeOracles: number;
  isValid: boolean;
}

export class OracleUpdater extends EventEmitter {
  private oracleAddress: Address;
  private priceFetcher: PriceFetcher;
  private updateInterval: number;
  private isRunning = false;
  private lastPrice: number = 0;
  private intervalHandle: NodeJS.Timeout | null = null;

  constructor(
    private tonClient: TonClientWrapper,
    oracleAddressString: string,
    priceSources: { binance?: boolean; coinbase?: boolean; kraken?: boolean },
    updateIntervalSeconds: number = 60
  ) {
    super();
    this.oracleAddress = Address.parse(oracleAddressString);
    this.priceFetcher = new PriceFetcher(priceSources);
    this.updateInterval = updateIntervalSeconds * 1000;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Oracle updater already running');
      return;
    }

    this.isRunning = true;

    // Get current price from contract
    const status = await this.getOracleStatus();
    this.lastPrice = Number(status.currentPrice) / 100; // Convert from cents

    logger.info(
      {
        oracleAddress: this.oracleAddress.toString(),
        currentPrice: this.lastPrice,
        updateInterval: this.updateInterval / 1000,
      },
      'Starting oracle updater'
    );

    // Initial update
    await this.updatePrice();

    // Schedule periodic updates
    this.intervalHandle = setInterval(() => {
      this.updatePrice().catch((err) => {
        logger.error({ err }, 'Failed to update price');
      });
    }, this.updateInterval);
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    logger.info('Oracle updater stopped');
  }

  async updatePrice(): Promise<boolean> {
    try {
      // Fetch aggregated price from exchanges
      const aggregated = await this.priceFetcher.getAggregatedPrice(2);

      // Validate deviation
      if (!this.priceFetcher.validatePriceDeviation(this.lastPrice, aggregated.price)) {
        logger.warn(
          {
            lastPrice: this.lastPrice,
            newPrice: aggregated.price,
          },
          'Price deviation too high, skipping update'
        );
        this.emit('deviation_warning', {
          lastPrice: this.lastPrice,
          newPrice: aggregated.price,
        });
        return false;
      }

      // Send update to contract
      const success = await this.submitPriceUpdate(aggregated.priceInCents);

      if (success) {
        this.lastPrice = aggregated.price;
        this.emit('price_updated', aggregated);
        logger.info(
          {
            price: aggregated.price,
            priceInCents: aggregated.priceInCents.toString(),
            sources: aggregated.sources.map((s) => s.source),
          },
          'Price updated successfully'
        );
      }

      return success;
    } catch (err) {
      logger.error({ err }, 'Failed to update price');
      this.emit('update_error', err);
      return false;
    }
  }

  private async submitPriceUpdate(priceInCents: bigint): Promise<boolean> {
    const queryId = BigInt(Date.now());
    const message = OracleOps.buildUpdatePriceMessage(queryId, priceInCents);

    const result = await this.tonClient.sendMessage(
      this.oracleAddress,
      toNano('0.01'), // Gas for price update
      message
    );

    return result.success;
  }

  async getOracleStatus(): Promise<OracleStatus> {
    const client = this.tonClient.getClient();

    const result = await client.runMethod(this.oracleAddress, 'get_oracle_status');

    return {
      currentPrice: result.stack.readBigNumber(),
      lastUpdate: result.stack.readNumber(),
      activeOracles: result.stack.readNumber(),
      isValid: result.stack.readNumber() === 1,
    };
  }

  async getCurrentPrice(): Promise<{
    price: number;
    priceInCents: bigint;
    isValid: boolean;
    age: number;
  }> {
    const client = this.tonClient.getClient();

    const priceResult = await client.runMethod(this.oracleAddress, 'get_btc_usd_price');
    const priceInCents = priceResult.stack.readBigNumber();

    const ageResult = await client.runMethod(this.oracleAddress, 'get_price_age');
    const age = ageResult.stack.readNumber();

    const validResult = await client.runMethod(this.oracleAddress, 'is_price_valid');
    const isValid = validResult.stack.readNumber() === 1;

    return {
      price: Number(priceInCents) / 100,
      priceInCents,
      isValid,
      age,
    };
  }

  // Force immediate price update (for manual trigger)
  async forceUpdate(): Promise<AggregatedPrice> {
    const aggregated = await this.priceFetcher.getAggregatedPrice(2);

    const success = await this.submitPriceUpdate(aggregated.priceInCents);

    if (success) {
      this.lastPrice = aggregated.price;
    }

    return aggregated;
  }

  getLastPrice(): number {
    return this.lastPrice;
  }
}
