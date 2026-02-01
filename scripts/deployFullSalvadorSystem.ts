import { toNano, Address, beginCell, Cell, contractAddress, Dictionary } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Deploy the complete Salvador Bridge System in correct order
 *
 * Usage: npx blueprint run deployFullSalvadorSystem
 *
 * Deployment order:
 * 1. UepMaster (for uBTC)
 * 2. CreditRegistry
 * 3. PriceOracle
 * 4. LightningBridge (linked to uBTC)
 * 5. CreditPoolV2 (linked to oracle & registry)
 * 6. VaultFactory entry for uBTC (optional)
 *
 * All addresses are saved to deployments.json
 */

interface Deployment {
    network: string;
    timestamp: string;
    deployer: string;
    contracts: {
        ubtcMaster: string;
        creditRegistry: string;
        priceOracle: string;
        lightningBridge: string;
        creditPoolV2: string;
        vaultFactory?: string;
    };
    config: {
        initialBtcPrice: number;
        mpcThreshold: number;
        mpcSignerCount: number;
        rateLimits: {
            perTx: string;
            perHour: string;
            perDay: string;
        };
    };
}

async function loadCode(name: string): Promise<Cell> {
    const compiledPath = `./build/${name}.compiled.json`;
    if (!fs.existsSync(compiledPath)) {
        throw new Error(`${name} not compiled! Run: npx blueprint build ${name}`);
    }
    return Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync(compiledPath, 'utf8')).hex, 'hex'))[0];
}

function addrHash(addr: Address): bigint {
    return BigInt('0x' + beginCell().storeAddress(addr).endCell().hash().toString('hex'));
}

export async function run(provider: NetworkProvider) {
    console.log('='.repeat(70));
    console.log('Salvador Bridge System - Full Deployment');
    console.log('='.repeat(70));

    const admin = provider.sender().address!;
    const currentTime = Math.floor(Date.now() / 1000);

    // === CONFIGURATION ===
    const config = {
        // BTC Price: $60,000 = 6,000,000 cents
        initialBtcPrice: 6000000n,

        // MPC Configuration (3-of-5 for testnet)
        mpcThreshold: 3,
        mpcSignerCount: 5,

        // Rate Limits (testnet - conservative)
        rateLimitPerTx: 10000000n,      // 0.1 BTC
        rateLimitPerHour: 50000000n,    // 0.5 BTC
        rateLimitPerDay: 100000000n,    // 1 BTC

        // ShardV8 config for uBTC
        shardConfig: beginCell()
            .storeUint(5, 16).storeUint(10, 16).storeUint(5, 16).storeUint(80, 16)
            .storeUint(50, 16).storeUint(30, 16).storeUint(50, 16).storeUint(10, 16).storeUint(50, 16)
            .endCell(),
    };

    console.log('\nDeployer:', admin.toString());
    console.log('Network:', provider.network());
    console.log('\nConfiguration:');
    console.log('  Initial BTC Price: $' + (Number(config.initialBtcPrice) / 100).toLocaleString());
    console.log('  MPC Threshold:', config.mpcThreshold, 'of', config.mpcSignerCount);
    console.log('  Rate Limits: 0.1/0.5/1.0 BTC (tx/hour/day)');

    // === CHECK ALL CONTRACTS ARE COMPILED ===
    console.log('\n[1/6] Checking compiled contracts...');
    const requiredContracts = ['UepMaster', 'ShardV8', 'CreditRegistry', 'PriceOracle', 'LightningBridge', 'CreditPoolV2'];
    for (const name of requiredContracts) {
        try {
            await loadCode(name);
            console.log(`  [OK] ${name}`);
        } catch (e) {
            console.error(`  [MISSING] ${name}`);
            console.error('\nPlease compile all contracts first:');
            console.error('  npx blueprint build --all');
            process.exit(1);
        }
    }

    const deployed: Record<string, Address> = {};

    // ================================================================
    // STEP 1: Deploy UepMaster for uBTC
    // ================================================================
    console.log('\n[2/6] Deploying UepMaster (uBTC)...');

    const uepMasterCode = await loadCode('UepMaster');
    const shardV8Code = await loadCode('ShardV8');

    // We need to pre-calculate the master address to use in data
    const uepMasterData = beginCell()
        .storeAddress(admin)       // admin
        .storeUint(0, 120)         // total_supply
        .storeRef(shardV8Code)     // shard_code
        .storeRef(config.shardConfig)  // config
        .endCell();

    const ubtcMasterAddr = contractAddress(0, { code: uepMasterCode, data: uepMasterData });
    console.log('  Address:', ubtcMasterAddr.toString());

    await provider.sender().send({
        to: ubtcMasterAddr,
        value: toNano('0.1'),
        init: { code: uepMasterCode, data: uepMasterData },
    });
    deployed['ubtcMaster'] = ubtcMasterAddr;

    // Wait for deployment
    await new Promise(r => setTimeout(r, 10000));
    console.log('  Deployed!');

    // ================================================================
    // STEP 2: Deploy CreditRegistry
    // ================================================================
    console.log('\n[3/6] Deploying CreditRegistry...');

    const registryCode = await loadCode('CreditRegistry');
    const registryData = beginCell()
        .storeAddress(admin)  // admin
        .storeDict(null)      // scores dict (empty)
        .storeDict(null)      // delegations dict (empty)
        .endCell();

    const registryAddr = contractAddress(0, { code: registryCode, data: registryData });
    console.log('  Address:', registryAddr.toString());

    await provider.sender().send({
        to: registryAddr,
        value: toNano('0.1'),
        init: { code: registryCode, data: registryData },
    });
    deployed['creditRegistry'] = registryAddr;

    await new Promise(r => setTimeout(r, 10000));
    console.log('  Deployed!');

    // ================================================================
    // STEP 3: Deploy PriceOracle
    // ================================================================
    console.log('\n[4/6] Deploying PriceOracle...');

    const oracleCode = await loadCode('PriceOracle');

    // Build oracles dictionary with 3 oracle addresses (all admin for testnet)
    const oraclesDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());
    const oracleEntry = beginCell()
        .storeUint(config.initialBtcPrice, 64)  // price
        .storeUint(currentTime, 32)             // timestamp
        .endCell();

    // Add 3 oracle entries (same address for testnet)
    oraclesDict.set(addrHash(admin), oracleEntry);
    // In production, add 2 more different oracle addresses here

    const oracleData = beginCell()
        .storeAddress(admin)
        .storeUint(config.initialBtcPrice, 64)
        .storeUint(currentTime, 32)
        .storeDict(oraclesDict)
        .endCell();

    const oracleAddr = contractAddress(0, { code: oracleCode, data: oracleData });
    console.log('  Address:', oracleAddr.toString());

    await provider.sender().send({
        to: oracleAddr,
        value: toNano('0.1'),
        init: { code: oracleCode, data: oracleData },
    });
    deployed['priceOracle'] = oracleAddr;

    await new Promise(r => setTimeout(r, 10000));
    console.log('  Deployed!');

    // ================================================================
    // STEP 4: Deploy LightningBridge
    // ================================================================
    console.log('\n[5/6] Deploying LightningBridge...');

    const bridgeCode = await loadCode('LightningBridge');

    // Build signers dictionary (test keys)
    const signersDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());
    for (let i = 0; i < config.mpcSignerCount; i++) {
        const testKey = BigInt('0x' + Buffer.from(`test_signer_${i}_padded_to_32_bytes!`).toString('hex').slice(0, 64));
        signersDict.set(testKey, beginCell().storeUint(1, 1).endCell());
    }

    const rateLimitsRef = beginCell()
        .storeUint(config.rateLimitPerTx, 120)
        .storeUint(config.rateLimitPerHour, 120)
        .storeUint(config.rateLimitPerDay, 120)
        .storeUint(0, 120)           // hourly_volume
        .storeUint(0, 120)           // daily_volume
        .storeUint(currentTime, 32)  // last_hour_reset
        .storeUint(currentTime, 32)  // last_day_reset
        .endCell();

    const dictsRef = beginCell()
        .storeDict(signersDict)
        .storeDict(null)  // pending_withdrawals
        .storeDict(null)  // processed_hashes
        .endCell();

    const bridgeData = beginCell()
        .storeAddress(admin)
        .storeAddress(ubtcMasterAddr)  // Link to uBTC master!
        .storeUint(0, 1)               // paused = false
        .storeUint(config.mpcThreshold, 8)
        .storeUint(config.mpcSignerCount, 8)
        .storeUint(0, 120)             // total_minted
        .storeUint(0, 120)             // total_burned
        .storeUint(0, 64)              // nonce
        .storeRef(rateLimitsRef)
        .storeRef(dictsRef)
        .endCell();

    const bridgeAddr = contractAddress(0, { code: bridgeCode, data: bridgeData });
    console.log('  Address:', bridgeAddr.toString());

    await provider.sender().send({
        to: bridgeAddr,
        value: toNano('0.15'),
        init: { code: bridgeCode, data: bridgeData },
    });
    deployed['lightningBridge'] = bridgeAddr;

    await new Promise(r => setTimeout(r, 10000));
    console.log('  Deployed!');

    // ================================================================
    // STEP 5: Deploy CreditPoolV2
    // ================================================================
    console.log('\n[6/6] Deploying CreditPoolV2...');

    const poolCode = await loadCode('CreditPoolV2');

    const poolData = beginCell()
        .storeAddress(admin)
        .storeAddress(ubtcMasterAddr)   // token (uBTC)
        .storeUint(0, 120)              // total_deposits
        .storeUint(0, 120)              // total_borrowed
        .storeUint(0, 120)              // insurance_pool
        .storeDict(null)                // loans dict
        .storeAddress(registryAddr)     // credit_registry - LINKED!
        .storeAddress(oracleAddr)       // oracle_address - LINKED!
        .storeUint(config.initialBtcPrice, 64)
        .storeUint(currentTime, 32)
        .endCell();

    const poolAddr = contractAddress(0, { code: poolCode, data: poolData });
    console.log('  Address:', poolAddr.toString());

    await provider.sender().send({
        to: poolAddr,
        value: toNano('0.1'),
        init: { code: poolCode, data: poolData },
    });
    deployed['creditPoolV2'] = poolAddr;

    await new Promise(r => setTimeout(r, 10000));
    console.log('  Deployed!');

    // ================================================================
    // SAVE DEPLOYMENT INFO
    // ================================================================
    const deployment: Deployment = {
        network: provider.network(),
        timestamp: new Date().toISOString(),
        deployer: admin.toString(),
        contracts: {
            ubtcMaster: ubtcMasterAddr.toString(),
            creditRegistry: registryAddr.toString(),
            priceOracle: oracleAddr.toString(),
            lightningBridge: bridgeAddr.toString(),
            creditPoolV2: poolAddr.toString(),
        },
        config: {
            initialBtcPrice: Number(config.initialBtcPrice),
            mpcThreshold: config.mpcThreshold,
            mpcSignerCount: config.mpcSignerCount,
            rateLimits: {
                perTx: config.rateLimitPerTx.toString(),
                perHour: config.rateLimitPerHour.toString(),
                perDay: config.rateLimitPerDay.toString(),
            },
        },
    };

    const deploymentsPath = path.join(__dirname, '..', 'deployments.json');
    let deployments: Record<string, Deployment> = {};

    if (fs.existsSync(deploymentsPath)) {
        deployments = JSON.parse(fs.readFileSync(deploymentsPath, 'utf8'));
    }

    const key = `salvador-${provider.network()}-${Date.now()}`;
    deployments[key] = deployment;

    fs.writeFileSync(deploymentsPath, JSON.stringify(deployments, null, 2));

    // ================================================================
    // PRINT SUMMARY
    // ================================================================
    console.log('\n' + '='.repeat(70));
    console.log('Salvador Bridge System - Deployment Complete!');
    console.log('='.repeat(70));

    console.log('\nDeployed Contracts:');
    console.log('  uBTC Master:       ', ubtcMasterAddr.toString());
    console.log('  CreditRegistry:    ', registryAddr.toString());
    console.log('  PriceOracle:       ', oracleAddr.toString());
    console.log('  LightningBridge:   ', bridgeAddr.toString());
    console.log('  CreditPoolV2:      ', poolAddr.toString());

    console.log('\nContract Linkage:');
    console.log('  LightningBridge -> uBTC Master (for minting)');
    console.log('  CreditPoolV2 -> PriceOracle (for BTC/USD price)');
    console.log('  CreditPoolV2 -> CreditRegistry (for score verification)');
    console.log('  CreditPoolV2 -> uBTC Master (for loan disbursement)');

    console.log('\nDeployment saved to: deployments.json');

    console.log('\nNext Steps:');
    console.log('  1. Fund the LightningBridge with initial uBTC liquidity');
    console.log('  2. Fund the CreditPoolV2 with BTC for lending');
    console.log('  3. Set up MPC backend with production keys');
    console.log('  4. Configure oracle backend to push prices');
    console.log('  5. Deploy ton-watcher to monitor bridge events');
    console.log('  6. For production: Replace test signer keys!');

    console.log('\nWARNING: Testnet deployment uses placeholder MPC keys!');
    console.log('         Replace with production HSM keys before mainnet!');

    return deployed;
}
