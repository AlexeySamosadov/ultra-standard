import { toNano, Address, beginCell, Cell, contractAddress, Dictionary } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

const MULTISIG = 'EQDX28HZTcESgzlhKySsDaMT-b1WfY77Ka7LYPo5CgnmpUHz';

export async function run(provider: NetworkProvider) {
    const step = process.env.STEP || 'deploy_shard';
    const multisig = Address.parse(MULTISIG);
    const me = provider.sender().address!;
    
    if (step === 'deploy_shard') {
        // Deploy new shard with Multisig as admin
        const shardCode = Cell.fromBoc(Buffer.from(
            JSON.parse(fs.readFileSync('./build/ShardV8.compiled.json', 'utf8')).hex, 'hex'))[0];
        
        const config = beginCell()
            .storeUint(5, 16).storeUint(10, 16).storeUint(5, 16).storeUint(80, 16)
            .storeUint(50, 16).storeUint(30, 16).storeUint(50, 16).storeUint(10, 16).storeUint(50, 16)
            .endCell();
        
        const master = Address.parseRaw('0:0000000000000000000000000000000000000000000000000000000000000003');
        
        const data = beginCell()
            .storeAddress(master)
            .storeUint(4, 4) // shard 4 for our wallet
            .storeAddress(multisig) // MULTISIG AS ADMIN!
            .storeUint(0, 1)
            .storeRef(config)
            .storeRef(beginCell().endCell())
            .storeDict(null)
            .endCell();
        
        const shardAddr = contractAddress(0, { code: shardCode, data });
        
        console.log('Deploying Shard with Multisig admin...');
        console.log('Shard:', shardAddr.toString());
        console.log('Admin (Multisig):', multisig.toString());
        
        await provider.sender().send({
            to: shardAddr,
            value: toNano('0.1'),
            init: { code: shardCode, data },
        });
        
        console.log('Shard deployed!');
        return;
    }
    
    if (step === 'submit_pause') {
        // Submit emergency_pause via multisig
        const shardAddr = Address.parse(process.env.SHARD || '');
        
        const pauseBody = beginCell()
            .storeUint(0xDF, 32) // op::emergency_pause
            .storeUint(Date.now(), 64)
            .endCell();
        
        console.log('Submitting emergency_pause via Multisig...');
        
        await provider.sender().send({
            to: multisig,
            value: toNano('0.1'),
            body: beginCell()
                .storeUint(0x01, 32) // op::submit
                .storeUint(Date.now(), 64)
                .storeAddress(shardAddr)
                .storeCoins(toNano('0.02'))
                .storeRef(pauseBody)
                .endCell()
        });
        
        console.log('Submitted! Check tx_count');
        return;
    }
    
    if (step === 'execute') {
        const txId = parseInt(process.env.TX_ID || '1');
        
        console.log('Executing tx', txId, 'via Multisig...');
        
        await provider.sender().send({
            to: multisig,
            value: toNano('0.05'),
            body: beginCell()
                .storeUint(0x03, 32) // op::execute
                .storeUint(Date.now(), 64)
                .storeUint(txId, 64)
                .endCell()
        });
        
        console.log('Executed!');
        return;
    }
    
    if (step === 'check') {
        const txId = parseInt(process.env.TX_ID || '1');
        console.log('Check pending tx', txId);
        console.log('Use: curl "https://tonapi.io/v2/blockchain/accounts/' + MULTISIG + '/methods/get_pending?args=' + txId + '"');
        return;
    }
    
    console.log(`
MULTISIG ADMIN TEST

Steps:
1. STEP=deploy_shard  - Deploy shard with Multisig as admin
2. STEP=submit_pause SHARD=<addr> - Submit pause via multisig
3. STEP=execute TX_ID=1 - Execute after confirmations

Multisig: ${MULTISIG}
`);
}
