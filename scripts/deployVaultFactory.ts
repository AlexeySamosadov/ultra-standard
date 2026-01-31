import { toNano, Address, beginCell, Cell, contractAddress } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

export async function run(provider: NetworkProvider) {
    const admin = provider.sender().address!;
    
    const vaultCode = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/Vault.compiled.json', 'utf8')).hex, 'hex'))[0];
    const masterCode = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/UepMaster.compiled.json', 'utf8')).hex, 'hex'))[0];
    const shardCode = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/ShardV8.compiled.json', 'utf8')).hex, 'hex'))[0];
    const factoryCode = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/VaultFactory.compiled.json', 'utf8')).hex, 'hex'))[0];
    
    const data = beginCell()
        .storeAddress(admin)
        .storeRef(vaultCode)
        .storeRef(masterCode)
        .storeRef(shardCode)
        .storeUint(0, 32)  // wrapped_count
        .storeDict(null)   // wrapped dict
        .endCell();
    
    const addr = contractAddress(0, { code: factoryCode, data });
    
    console.log('Deploying VaultFactory...');
    console.log('Address:', addr.toString());
    console.log('Admin:', admin.toString());
    
    await provider.sender().send({
        to: addr,
        value: toNano('0.15'),
        init: { code: factoryCode, data },
    });
    
    console.log('Tx sent!');
    console.log('VaultFactory:', addr.toString());
}
