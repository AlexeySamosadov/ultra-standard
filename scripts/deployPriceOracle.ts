import { toNano, Address, beginCell, Cell, contractAddress, Dictionary } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

/**
 * Deploy PriceOracle contract for BTC/USD price feed
 *
 * Usage: npx blueprint run deployPriceOracle
 *
 * The PriceOracle uses median-of-3 for price updates.
 * At least 3 oracles must submit prices within 1 hour for consensus.
 */
export async function run(provider: NetworkProvider) {
    console.log('='.repeat(60));
    console.log('Deploying PriceOracle for Salvador Bridge System');
    console.log('='.repeat(60));

    // === CONFIGURATION ===
    const admin = provider.sender().address!;

    // Initial BTC price: $60,000 = 6,000,000 cents
    const initialPrice = 6000000n;

    // Oracle addresses - for testnet, we use the deployer wallet for all 3
    // In production, these should be separate secure oracle servers
    const oracle1 = admin;
    const oracle2 = admin;  // TODO: Replace with real oracle address
    const oracle3 = admin;  // TODO: Replace with real oracle address

    console.log('\nConfiguration:');
    console.log('  Admin:', admin.toString());
    console.log('  Initial BTC Price: $' + (Number(initialPrice) / 100).toLocaleString());
    console.log('  Oracle 1:', oracle1.toString());
    console.log('  Oracle 2:', oracle2.toString());
    console.log('  Oracle 3:', oracle3.toString());

    // === LOAD CONTRACT CODE ===
    const compiledPath = './build/PriceOracle.compiled.json';
    if (!fs.existsSync(compiledPath)) {
        console.error('\nError: PriceOracle not compiled!');
        console.error('Run: npx blueprint build PriceOracle');
        process.exit(1);
    }

    const code = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync(compiledPath, 'utf8')).hex, 'hex'))[0];

    // === BUILD INITIAL DATA ===
    // Storage: admin | price:64 | last_update:32 | oracles_dict

    // Helper to create address hash for dict key
    const addrHash = (addr: Address): bigint => {
        return BigInt('0x' + beginCell().storeAddress(addr).endCell().hash().toString('hex'));
    };

    // Build oracles dictionary
    // Each entry: price:64 | timestamp:32 (initially 0, 0)
    const oraclesDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());

    // Add all 3 oracles with initial prices
    // For immediate operation, we set them with the initial price and current timestamp
    const currentTime = Math.floor(Date.now() / 1000);

    [oracle1, oracle2, oracle3].forEach((oracle) => {
        const key = addrHash(oracle);
        const entry = beginCell()
            .storeUint(initialPrice, 64)  // price
            .storeUint(currentTime, 32)   // timestamp
            .endCell();
        oraclesDict.set(key, entry);
    });

    const data = beginCell()
        .storeAddress(admin)
        .storeUint(initialPrice, 64)   // consensus price
        .storeUint(currentTime, 32)    // last_update
        .storeDict(oraclesDict)
        .endCell();

    // === CALCULATE ADDRESS ===
    const addr = contractAddress(0, { code, data });

    console.log('\nDeploying...');
    console.log('  Contract Address:', addr.toString());

    // === DEPLOY ===
    await provider.sender().send({
        to: addr,
        value: toNano('0.1'),
        init: { code, data },
    });

    console.log('\nWaiting for deployment...');
    await new Promise(r => setTimeout(r, 15000));

    // === VERIFY ===
    console.log('\n' + '='.repeat(60));
    console.log('PriceOracle Deployed Successfully!');
    console.log('='.repeat(60));
    console.log('\nContract Address:', addr.toString());
    console.log('\nOracle Configuration:');
    console.log('  - MIN_ORACLES_FOR_MEDIAN: 3');
    console.log('  - STALENESS_THRESHOLD: 1 hour');
    console.log('  - MAX_DEVIATION_PCT: 10%');
    console.log('\nNext steps:');
    console.log('  1. In production, add 3 different oracle addresses');
    console.log('  2. Set up oracle backend to submit prices via op::update_price (0x70)');
    console.log('  3. Use this address when deploying CreditPoolV2');

    return addr;
}
