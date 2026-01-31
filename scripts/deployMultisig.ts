import { toNano, Address, beginCell, Cell, contractAddress, Dictionary } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

/**
 * Deploy 2-of-3 Multisig for admin operations
 *
 * SECURITY: This multisig address should be used as 'admin' in:
 * - UepMaster, ShardV8, CreditPool, Vault, VaultFactory
 *
 * Usage: npx blueprint run deployMultisig
 */
export async function run(provider: NetworkProvider) {
    // === CONFIGURE YOUR 3 OWNERS HERE ===
    const owner1 = provider.sender().address!;  // Your hot wallet
    // TODO: Add 2 more owners for production!
    // const owner2 = Address.parse('EQB...');  // Second signer
    // const owner3 = Address.parse('EQC...');  // Cold storage (backup)

    const threshold = 2;  // 2-of-3 required for security
    const owners = [owner1];  // TODO: Add owner2, owner3

    // WARNING: 1-of-1 is for TESTING ONLY!
    if (owners.length < 3) {
        console.log('\n⚠️  WARNING: Using', owners.length, 'owner(s) with threshold', Math.min(threshold, owners.length));
        console.log('⚠️  For PRODUCTION, add 3 owners with 2-of-3 threshold!\n');
    }
    // =====================================

    const code = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/Multisig.compiled.json', 'utf8')).hex, 'hex'))[0];

    // Build owners dict
    const ownersDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());
    for (const owner of owners) {
        const ownerKey = BigInt('0x' + beginCell().storeAddress(owner).endCell().hash().toString('hex'));
        ownersDict.set(ownerKey, beginCell().storeUint(1, 1).endCell());
    }

    const actualThreshold = Math.min(threshold, owners.length);
    const data = beginCell()
        .storeUint(actualThreshold, 8)
        .storeUint(owners.length, 8)
        .storeDict(ownersDict)
        .storeUint(0, 64)
        .storeDict(null)
        .endCell();

    const addr = contractAddress(0, { code, data });

    console.log('Deploying Multisig...');
    console.log('Address:', addr.toString());
    console.log('Owners:', owners.length);
    console.log('Threshold:', actualThreshold, 'of', owners.length);

    await provider.sender().send({
        to: addr,
        value: toNano('0.1'),
        init: { code, data },
    });

    console.log('\n✅ Multisig deployed:', addr.toString());
    console.log('\n📋 Next steps:');
    console.log('   1. Add this address as "admin" in contract deployments');
    console.log('   2. For production: add 2 more owners via op::add_owner');
    console.log('   3. Change threshold to 2 via op::change_threshold');
}
