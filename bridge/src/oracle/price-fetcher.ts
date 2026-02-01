import axios from 'axios';
import pino from 'pino';

const logger = pino({ name: 'price-fetcher' });

export interface PriceData {
  source: string;
  price: number; // In USD with 2 decimal places (e.g., 60000.50)
  timestamp: Date;
}

export interface AggregatedPrice {
  price: number;
  priceInCents: bigint;
  sources: PriceData[];
  timestamp: Date;
}

export class PriceFetcher {
  private enabledSources: {
    binance: boolean;
    coinbase: boolean;
    kraken: boolean;
  };

  constructor(
    sources: { binance?: boolean; coinbase?: boolean; kraken?: boolean } = {}
  ) {
    this.enabledSources = {
      binance: sources.binance ?? true,
      coinbase: sources.coinbase ?? true,
      kraken: sources.kraken ?? true,
    };
  }

  async fetchFromBinance(): Promise<PriceData | null> {
    if (!this.enabledSources.binance) return null;

    try {
      const response = await axios.get(
        'https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT',
        { timeout: 5000 }
      );

      const price = parseFloat(response.data.price);

      logger.debug({ source: 'binance', price }, 'Fetched price');

      return {
        source: 'binance',
        price,
        timestamp: new Date(),
      };
    } catch (err) {
      logger.warn({ err }, 'Failed to fetch from Binance');
      return null;
    }
  }

  async fetchFromCoinbase(): Promise<PriceData | null> {
    if (!this.enabledSources.coinbase) return null;

    try {
      const response = await axios.get(
        'https://api.coinbase.com/v2/prices/BTC-USD/spot',
        { timeout: 5000 }
      );

      const price = parseFloat(response.data.data.amount);

      logger.debug({ source: 'coinbase', price }, 'Fetched price');

      return {
        source: 'coinbase',
        price,
        timestamp: new Date(),
      };
    } catch (err) {
      logger.warn({ err }, 'Failed to fetch from Coinbase');
      return null;
    }
  }

  async fetchFromKraken(): Promise<PriceData | null> {
    if (!this.enabledSources.kraken) return null;

    try {
      const response = await axios.get(
        'https://api.kraken.com/0/public/Ticker?pair=XBTUSD',
        { timeout: 5000 }
      );

      const tickerData = response.data.result.XXBTZUSD;
      const price = parseFloat(tickerData.c[0]); // Last trade closed price

      logger.debug({ source: 'kraken', price }, 'Fetched price');

      return {
        source: 'kraken',
        price,
        timestamp: new Date(),
      };
    } catch (err) {
      logger.warn({ err }, 'Failed to fetch from Kraken');
      return null;
    }
  }

  async fetchAllPrices(): Promise<PriceData[]> {
    const results = await Promise.allSettled([
      this.fetchFromBinance(),
      this.fetchFromCoinbase(),
      this.fetchFromKraken(),
    ]);

    const prices: PriceData[] = [];

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) {
        prices.push(result.value);
      }
    }

    return prices;
  }

  calculateMedianPrice(prices: PriceData[]): number {
    if (prices.length === 0) {
      throw new Error('No prices available');
    }

    // Sort prices
    const sorted = [...prices].sort((a, b) => a.price - b.price);

    const mid = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
      // Even number of prices - average of two middle values
      return (sorted[mid - 1].price + sorted[mid].price) / 2;
    } else {
      // Odd number - middle value
      return sorted[mid].price;
    }
  }

  async getAggregatedPrice(minSources: number = 2): Promise<AggregatedPrice> {
    const prices = await this.fetchAllPrices();

    if (prices.length < minSources) {
      throw new Error(
        `Insufficient price sources: got ${prices.length}, need ${minSources}`
      );
    }

    const medianPrice = this.calculateMedianPrice(prices);

    // Convert to cents (integer) for contract
    const priceInCents = BigInt(Math.round(medianPrice * 100));

    logger.info(
      {
        medianPrice,
        priceInCents: priceInCents.toString(),
        sources: prices.map((p) => p.source),
      },
      'Calculated aggregated price'
    );

    return {
      price: medianPrice,
      priceInCents,
      sources: prices,
      timestamp: new Date(),
    };
  }

  // Validate price against previous (max 10% deviation)
  validatePriceDeviation(
    currentPrice: number,
    newPrice: number,
    maxDeviationPercent: number = 10
  ): boolean {
    if (currentPrice === 0) return true; // First price always valid

    const deviation = Math.abs((newPrice - currentPrice) / currentPrice) * 100;
    return deviation <= maxDeviationPercent;
  }
}
