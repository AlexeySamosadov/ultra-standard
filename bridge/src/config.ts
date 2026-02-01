import { z } from 'zod';
import { config as dotenvConfig } from 'dotenv';

dotenvConfig();

// MPC Party configuration schema
const MpcPartySchema = z.object({
  id: z.number(),
  endpoint: z.string().url(),
  publicKey: z.string().min(64),
});

export type MpcParty = z.infer<typeof MpcPartySchema>;

// Configuration schema with validation
const ConfigSchema = z.object({
  // Server
  port: z.number().default(3001),
  nodeEnv: z.enum(['development', 'production', 'test']).default('development'),
  logLevel: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),

  // LND
  lnd: z.object({
    host: z.string(),
    macaroonPath: z.string(),
    tlsCertPath: z.string(),
  }),

  // TON
  ton: z.object({
    endpoint: z.string().url(),
    apiKey: z.string().optional(),
    bridgeAddress: z.string(),
    oracleAddress: z.string(),
    ubtcMasterAddress: z.string(),
    walletMnemonic: z.string(),
    walletVersion: z.enum(['v3r2', 'v4', 'v5']).default('v4'),
  }),

  // MPC
  mpc: z.object({
    threshold: z.number().min(1).max(10).default(3),
    parties: z.array(MpcPartySchema),
    signatureTimeout: z.number().default(30000),
  }),

  // Oracle
  oracle: z.object({
    updateInterval: z.number().default(60),
    sources: z.object({
      binance: z.boolean().default(true),
      coinbase: z.boolean().default(true),
      kraken: z.boolean().default(true),
    }),
  }),

  // Rate Limits (in satoshis)
  rateLimits: z.object({
    perTx: z.number().default(1_000_000),
    perHour: z.number().default(10_000_000),
    perDay: z.number().default(100_000_000),
  }),

  // Security
  security: z.object({
    adminApiKey: z.string().optional(),
    corsOrigins: z.array(z.string()).default(['http://localhost:3000']),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

// Parse MPC parties from environment
function parseMpcParties(): MpcParty[] {
  const parties: MpcParty[] = [];
  const partyCount = parseInt(process.env.MPC_PARTIES || '5', 10);

  for (let i = 1; i <= partyCount; i++) {
    const endpoint = process.env[`MPC_PARTY_${i}_ENDPOINT`];
    const pubkey = process.env[`MPC_PARTY_${i}_PUBKEY`];

    if (endpoint && pubkey) {
      parties.push({
        id: i,
        endpoint,
        publicKey: pubkey,
      });
    }
  }

  return parties;
}

// Build configuration from environment
function buildConfig(): Config {
  const config = {
    port: parseInt(process.env.PORT || '3001', 10),
    nodeEnv: process.env.NODE_ENV as 'development' | 'production' | 'test',
    logLevel: process.env.LOG_LEVEL as Config['logLevel'],

    lnd: {
      host: process.env.LND_HOST || 'localhost:10009',
      macaroonPath: process.env.LND_MACAROON_PATH || '',
      tlsCertPath: process.env.LND_TLS_CERT_PATH || '',
    },

    ton: {
      endpoint: process.env.TON_ENDPOINT || 'https://testnet.toncenter.com/api/v2/jsonRPC',
      apiKey: process.env.TON_API_KEY,
      bridgeAddress: process.env.BRIDGE_CONTRACT_ADDRESS || '',
      oracleAddress: process.env.ORACLE_CONTRACT_ADDRESS || '',
      ubtcMasterAddress: process.env.UBTC_MASTER_ADDRESS || '',
      walletMnemonic: process.env.WALLET_MNEMONIC || '',
      walletVersion: (process.env.WALLET_VERSION || 'v4') as Config['ton']['walletVersion'],
    },

    mpc: {
      threshold: parseInt(process.env.MPC_THRESHOLD || '3', 10),
      parties: parseMpcParties(),
      signatureTimeout: parseInt(process.env.MPC_SIGNATURE_TIMEOUT || '30000', 10),
    },

    oracle: {
      updateInterval: parseInt(process.env.ORACLE_UPDATE_INTERVAL || '60', 10),
      sources: {
        binance: process.env.PRICE_SOURCE_BINANCE !== 'false',
        coinbase: process.env.PRICE_SOURCE_COINBASE !== 'false',
        kraken: process.env.PRICE_SOURCE_KRAKEN !== 'false',
      },
    },

    rateLimits: {
      perTx: parseInt(process.env.RATE_LIMIT_PER_TX || '1000000', 10),
      perHour: parseInt(process.env.RATE_LIMIT_PER_HOUR || '10000000', 10),
      perDay: parseInt(process.env.RATE_LIMIT_PER_DAY || '100000000', 10),
    },

    security: {
      adminApiKey: process.env.ADMIN_API_KEY,
      corsOrigins: process.env.CORS_ORIGINS?.split(',').map((s) => s.trim()) || [
        'http://localhost:3000',
      ],
    },
  };

  return ConfigSchema.parse(config);
}

export const config = buildConfig();
