import { toNano, Address, beginCell, Cell, contractAddress, Dictionary } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

/**
 * Deploy LightningBridge contract for BTC<>TON bridging
 *
 * Usage: npx blueprint run deployLightningBridge
 *
 * The bridge uses MPC threshold signatures (3-of-5) for security.
 * Rate limits protect against exploits.
 */
export async function run(provider: NetworkProvider) {
    console.log('='.repeat(60));
    console.log('Deploying LightningBridge for Salvador Bridge System');
    console.log('='.repeat(60));

    // === CONFIGURATION ===
    const admin = provider.sender().address!;

    // uBTC Master address - set this after deploying UepMaster for uBTC
    // For now, use a placeholder that will be updated
    const ubtcMasterPlaceholder = admin;  // TODO: Replace with actual uBTC master

    // MPC Signer configuration
    // For testnet: 3-of-5 threshold with test keys
    // In production: Use proper HSM-backed keys
    const threshold = 3;
    const signerCount = 5;

    // Generate test signer public keys (256-bit)
    // In production, these come from your MPC key ceremony
    const testSignerKeys: bigint[] = [];
    for (let i = 0; i < signerCount; i++) {
        // Using deterministic test keys based on index
        // NEVER use this in production!
        const testKey = BigInt('0x' + Buffer.from(`test_signer_${i}_padded_to_32_bytes!`).toString('hex').slice(0, 64));
        testSignerKeys.push(testKey);
    }

    // Rate limits for TESTNET (conservative)
    // All amounts in satoshi (1 BTC = 100,000,000 sat)
    const rateLimitPerTx = 10000000n;      // 0.1 BTC per transaction
    const rateLimitPerHour = 50000000n;    // 0.5 BTC per hour
    const rateLimitPerDay = 100000000n;    // 1 BTC per day

    console.log('\nConfiguration:');
    console.log('  Admin:', admin.toString());
    console.log('  uBTC Master:', ubtcMasterPlaceholder.toString(), '(placeholder)');
    console.log('  MPC Threshold:', threshold, 'of', signerCount);
    console.log('  Rate Limits (testnet):');
    console.log('    Per TX:', (Number(rateLimitPerTx) / 100000000).toFixed(2), 'BTC');
    console.log('    Per Hour:', (Number(rateLimitPerHour) / 100000000).toFixed(2), 'BTC');
    console.log('    Per Day:', (Number(rateLimitPerDay) / 100000000).toFixed(2), 'BTC');

    // === LOAD CONTRACT CODE ===
    const compiledPath = './build/LightningBridge.compiled.json';
    if (!fs.existsSync(compiledPath)) {
        console.error('\nError: LightningBridge not compiled!');
        console.error('Run: npx blueprint build LightningBridge');
        process.exit(1);
    }

    const code = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync(compiledPath, 'utf8')).hex, 'hex'))[0];

    // === BUILD SIGNERS DICTIONARY ===
    const signersDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());
    testSignerKeys.forEach((pubkey) => {
        signersDict.set(pubkey, beginCell().storeUint(1, 1).endCell());
    });

    // === BUILD INITIAL DATA ===
    // Storage layout (from contract):
    // admin:MsgAddr | ubtc_master:MsgAddr | paused:1 | threshold:8 | signers_count:8 |
    // total_minted:120 | total_burned:120 | nonce:64 |
    // ref1: rate_limit_per_tx:120 | rate_limit_per_hour:120 | rate_limit_per_day:120 |
    //       hourly_volume:120 | daily_volume:120 | last_hour_reset:32 | last_day_reset:32
    // ref2: signers_dict | pending_withdrawals | processed_hashes

    const currentTime = Math.floor(Date.now() / 1000);

    const rateLimitsRef = beginCell()
        .storeUint(rateLimitPerTx, 120)
        .storeUint(rateLimitPerHour, 120)
        .storeUint(rateLimitPerDay, 120)
        .storeUint(0, 120)           // hourly_volume
        .storeUint(0, 120)           // daily_volume
        .storeUint(currentTime, 32)  // last_hour_reset
        .storeUint(currentTime, 32)  // last_day_reset
        .endCell();

    const dictsRef = beginCell()
        .storeDict(signersDict)
        .storeDict(null)  // pending_withdrawals (empty)
        .storeDict(null)  // processed_hashes (empty)
        .endCell();

    const data = beginCell()
        .storeAddress(admin)
        .storeAddress(ubtcMasterPlaceholder)
        .storeUint(0, 1)              // paused = false
        .storeUint(threshold, 8)
        .storeUint(signerCount, 8)
        .storeUint(0, 120)            // total_minted
        .storeUint(0, 120)            // total_burned
        .storeUint(0, 64)             // nonce
        .storeRef(rateLimitsRef)
        .storeRef(dictsRef)
        .endCell();

    // === CALCULATE ADDRESS ===
    const addr = contractAddress(0, { code, data });

    console.log('\nDeploying...');
    console.log('  Contract Address:', addr.toString());

    // === DEPLOY ===
    await provider.sender().send({
        to: addr,
        value: toNano('0.15'),
        init: { code, data },
    });

    console.log('\nWaiting for deployment...');
    await new Promise(r => setTimeout(r, 15000));

    // === PRINT RESULTS ===
    console.log('\n' + '='.repeat(60));
    console.log('LightningBridge Deployed Successfully!');
    console.log('='.repeat(60));
    console.log('\nContract Address:', addr.toString());
    console.log('\nMPC Signer Public Keys:');
    testSignerKeys.forEach((key, i) => {
        console.log(`  Signer ${i + 1}: 0x${key.toString(16).padStart(64, '0').slice(0, 16)}...`);
    });
    console.log('\nOperations:');
    console.log('  - mint_from_lightning (0xb0): MPC mints uBTC after Lightning payment');
    console.log('  - burn_to_lightning (0xb1): User burns uBTC for Lightning withdrawal');
    console.log('  - confirm_withdrawal (0xb2): MPC confirms Lightning payment sent');
    console.log('  - emergency_pause (0xb4): Any signer can pause');
    console.log('\nNext steps:');
    console.log('  1. Deploy UepMaster for uBTC');
    console.log('  2. Update ubtc_master address in bridge');
    console.log('  3. Set up MPC backend with proper keys');
    console.log('  4. Configure ton-watcher to monitor burn events');

    return addr;
}
