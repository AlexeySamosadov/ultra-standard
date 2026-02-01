import { toNano, Address, beginCell, Cell, contractAddress } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

/**
 * Deploy CreditPoolV2 contract for BTC-backed loans
 *
 * Usage: npx blueprint run deployCreditPoolV2
 *
 * CreditPoolV2 features:
 * - USD-denominated loan limits based on credit score
 * - Oracle-based BTC/USD price feed
 * - 120% collateralization ratio for liquidation
 * - Score-based undercollateralized lending
 */
export async function run(provider: NetworkProvider) {
    console.log('='.repeat(60));
    console.log('Deploying CreditPoolV2 for Salvador Credit System');
    console.log('='.repeat(60));

    // === CONFIGURATION ===
    const admin = provider.sender().address!;

    // These addresses should be set from previous deployments
    // For testnet, use placeholders that will be configured later
    const oracleAddress = admin;    // TODO: Replace with deployed PriceOracle
    const registryAddress = admin;  // TODO: Replace with deployed CreditRegistry
    const tokenAddress = admin;     // TODO: Replace with uBTC master address

    // Initial BTC price: $60,000 = 6,000,000 cents
    const initialBtcPrice = 6000000n;

    console.log('\nConfiguration:');
    console.log('  Admin:', admin.toString());
    console.log('  Oracle:', oracleAddress.toString(), '(placeholder)');
    console.log('  Registry:', registryAddress.toString(), '(placeholder)');
    console.log('  Token (uBTC):', tokenAddress.toString(), '(placeholder)');
    console.log('  Initial BTC Price: $' + (Number(initialBtcPrice) / 100).toLocaleString());
    console.log('\nLoan Parameters:');
    console.log('  - Liquidation Ratio: 120%');
    console.log('  - Score Multiplier: 20 (score * 20 = max USD cents)');
    console.log('  - Min Score for Loan: 300');
    console.log('  - Price Staleness: 1 hour max');
    console.log('  - Loan Term: 30 days');
    console.log('  - Insurance Fee: 0.5%');

    // === LOAD CONTRACT CODE ===
    const compiledPath = './build/CreditPoolV2.compiled.json';
    if (!fs.existsSync(compiledPath)) {
        console.error('\nError: CreditPoolV2 not compiled!');
        console.error('Run: npx blueprint build CreditPoolV2');
        process.exit(1);
    }

    const code = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync(compiledPath, 'utf8')).hex, 'hex'))[0];

    // === BUILD INITIAL DATA ===
    // Storage: admin, token, total_deposits, total_borrowed, insurance_pool,
    //          loans{}, credit_registry, oracle_address,
    //          btc_price (USD cents per BTC), price_timestamp

    const currentTime = Math.floor(Date.now() / 1000);

    const data = beginCell()
        .storeAddress(admin)
        .storeAddress(tokenAddress)     // token (uBTC)
        .storeUint(0, 120)              // total_deposits (satoshi)
        .storeUint(0, 120)              // total_borrowed (satoshi)
        .storeUint(0, 120)              // insurance_pool (satoshi)
        .storeDict(null)                // loans dict (empty)
        .storeAddress(registryAddress)  // credit_registry
        .storeAddress(oracleAddress)    // oracle_address
        .storeUint(initialBtcPrice, 64) // btc_price (USD cents)
        .storeUint(currentTime, 32)     // price_timestamp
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

    // === PRINT RESULTS ===
    console.log('\n' + '='.repeat(60));
    console.log('CreditPoolV2 Deployed Successfully!');
    console.log('='.repeat(60));
    console.log('\nContract Address:', addr.toString());
    console.log('\nOperations:');
    console.log('  - deposit (0x80): Lenders add BTC liquidity');
    console.log('  - withdraw (0x81): Lenders remove liquidity');
    console.log('  - borrow (0x82): Borrow via CreditRegistry (score-verified)');
    console.log('  - repay (0x83): Repay loan');
    console.log('  - liquidate (0x84): Liquidate undercollateralized/overdue loans');
    console.log('  - add_collateral (0x85): User adds collateral to loan');
    console.log('  - set_oracle (0x96): Admin sets oracle address');
    console.log('  - update_price (0xb2): Oracle updates BTC price');
    console.log('\nScore-based Loan Limits:');
    console.log('  - Score 300: $60 max');
    console.log('  - Score 500: $100 max');
    console.log('  - Score 700: $140 max');
    console.log('  - Score 1000: $200 max');
    console.log('\nNext steps:');
    console.log('  1. Deploy CreditRegistry if not already deployed');
    console.log('  2. Set correct oracle address via set_oracle (0x96)');
    console.log('  3. Seed pool with initial BTC liquidity via deposit');
    console.log('  4. Configure CreditRegistry to forward borrows to this pool');

    return addr;
}
