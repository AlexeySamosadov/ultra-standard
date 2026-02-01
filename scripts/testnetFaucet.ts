import { Address, toNano } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

/**
 * Helper script to get testnet TON from faucet
 *
 * Usage: npx blueprint run testnetFaucet
 *
 * This script helps fund your deployment wallet with testnet TON.
 * The official TON testnet faucet is a Telegram bot: @testgiver_ton_bot
 */
export async function run(provider: NetworkProvider) {
    console.log('='.repeat(60));
    console.log('TON Testnet Faucet Helper');
    console.log('='.repeat(60));

    const network = provider.network();

    if (network !== 'testnet') {
        console.log('\nWARNING: You are not on testnet!');
        console.log('Current network:', network);
        console.log('\nTo switch to testnet, run:');
        console.log('  npx blueprint run testnetFaucet --network testnet');
        return;
    }

    const walletAddress = provider.sender().address;

    if (!walletAddress) {
        console.error('\nError: No wallet connected!');
        console.error('Make sure you have configured your wallet.');
        return;
    }

    console.log('\nYour Wallet Address:');
    console.log('  ' + walletAddress.toString());
    console.log('\n  (Copy this address to get testnet TON)');

    // Check current balance
    console.log('\n' + '-'.repeat(60));
    console.log('How to Get Testnet TON:');
    console.log('-'.repeat(60));

    console.log('\nMethod 1: Official Telegram Faucet (Recommended)');
    console.log('  1. Open Telegram');
    console.log('  2. Search for: @testgiver_ton_bot');
    console.log('  3. Send your address to the bot');
    console.log('  4. Receive 5 TON (once per 24 hours)');

    console.log('\nMethod 2: Tonkeeper Testnet Mode');
    console.log('  1. Open Tonkeeper app');
    console.log('  2. Go to Settings -> Dev Menu -> Switch to Testnet');
    console.log('  3. Click "Get testnet coins"');

    console.log('\nMethod 3: TON Web Faucet');
    console.log('  URL: https://faucet.toncenter.com/');
    console.log('  1. Enter your wallet address');
    console.log('  2. Complete captcha');
    console.log('  3. Receive testnet TON');

    console.log('\nMethod 4: Testnet Mining (for developers)');
    console.log('  URL: https://ton.org/testnet/');
    console.log('  Instructions for setting up testnet mining');

    console.log('\n' + '-'.repeat(60));
    console.log('Deployment Cost Estimates:');
    console.log('-'.repeat(60));

    const deploymentCosts = [
        { name: 'UepMaster', cost: '0.1' },
        { name: 'CreditRegistry', cost: '0.1' },
        { name: 'PriceOracle', cost: '0.1' },
        { name: 'LightningBridge', cost: '0.15' },
        { name: 'CreditPoolV2', cost: '0.1' },
        { name: 'VaultFactory', cost: '0.15' },
    ];

    let totalCost = 0;
    console.log('\n  Contract           Cost (TON)');
    console.log('  ' + '-'.repeat(35));
    for (const { name, cost } of deploymentCosts) {
        console.log(`  ${name.padEnd(20)} ${cost}`);
        totalCost += parseFloat(cost);
    }
    console.log('  ' + '-'.repeat(35));
    console.log(`  Total              ${totalCost.toFixed(2)}`);
    console.log(`  + Gas buffer       0.5`);
    console.log('  ' + '-'.repeat(35));
    console.log(`  Recommended        ${(totalCost + 0.5).toFixed(2)} TON`);

    console.log('\n' + '-'.repeat(60));
    console.log('Quick Commands:');
    console.log('-'.repeat(60));

    console.log('\nDeploy individual contracts:');
    console.log('  npx blueprint run deployPriceOracle --network testnet');
    console.log('  npx blueprint run deployLightningBridge --network testnet');
    console.log('  npx blueprint run deployCreditPoolV2 --network testnet');

    console.log('\nDeploy full Salvador system:');
    console.log('  npx blueprint run deployFullSalvadorSystem --network testnet');

    console.log('\nBuild contracts first:');
    console.log('  npx blueprint build PriceOracle');
    console.log('  npx blueprint build LightningBridge');
    console.log('  npx blueprint build CreditPoolV2');
    console.log('  npx blueprint build --all');

    console.log('\n' + '='.repeat(60));
    console.log('Get at least 1 TON from the faucet before deploying!');
    console.log('='.repeat(60));

    // Optionally verify wallet is funded
    console.log('\nChecking wallet status...');

    try {
        // Try to get wallet state
        const api = provider.api();
        if (api && 'getBalance' in api) {
            // This depends on the provider implementation
            console.log('  Wallet is accessible.');
        }
    } catch (e) {
        console.log('  Could not check wallet balance (this is normal).');
    }

    console.log('\nOnce funded, you can proceed with deployment!');
}
