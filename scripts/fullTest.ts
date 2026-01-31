import { toNano, Address, beginCell, internal } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { WalletContractV4 } from '@ton/ton';

const SHARD = 'EQBmud5ECmdzJgJqqt6jUNxTplCn_LUwkIfgv8n6DRkqjkjB';
const MNEMONIC1 = 'bamboo subway animal rain pass pumpkin indicate giant tuition nothing brass tank chapter sound require oyster draft there marble nest like eagle eagle sense';
const MNEMONIC2 = 'urban either because cave kick anxiety dry clog slam blouse please tell fitness join usual exchange slice gloom snow rural actual blade body sense';

async function getWallet2() {
    const keyPair = await mnemonicToPrivateKey(MNEMONIC2.split(' '));
    return WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });
}

export async function run(provider: NetworkProvider) {
    const shardV8 = Address.parse(SHARD);
    const wallet1 = provider.sender().address!;
    const wallet2 = (await getWallet2()).address;
    
    const step = process.env.STEP || 'info';
    
    console.log('Wallet1:', wallet1.toString());
    console.log('Wallet2:', wallet2.toString());
    console.log('ShardV8:', SHARD);
    console.log('Step:', step);
    console.log('---');
    
    // ===== SETUP =====
    if (step === 'fund') {
        // Send 0.5 TON to wallet2 for gas with state init
        console.log('Funding and initializing wallet2 with 0.5 TON...');
        const keyPair2 = await mnemonicToPrivateKey(MNEMONIC2.split(' '));
        const w2 = await getWallet2();
        
        await provider.sender().send({
            to: wallet2,
            value: toNano('0.5'),
            init: w2.init,
        });
    }
    
    if (step === 'mint_all') {
        // Mint both wallets with tokens
        console.log('Minting wallet1: 1000 tokens, bscore 100, cscore 300...');
        const mint1 = beginCell()
            .storeUint(0x11, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet1)
            .storeCoins(toNano('1000')).storeUint(100, 16).storeUint(300, 16)
            .storeCoins(toNano('500')).storeCoins(0).storeUint(0, 32)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: mint1 });
        
        console.log('Minting wallet2: 500 tokens, bscore 50, cscore 0...');
        const mint2 = beginCell()
            .storeUint(0x11, 32).storeUint(Date.now() + 1, 64)
            .storeAddress(wallet2)
            .storeCoins(toNano('500')).storeUint(50, 16).storeUint(0, 16)
            .storeCoins(toNano('300')).storeCoins(0).storeUint(0, 32)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: mint2 });
    }
    
    if (step === 'mint_w2') {
        console.log('Minting wallet2: 500 tokens, bscore 50...');
        const mint2 = beginCell()
            .storeUint(0x11, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet2)
            .storeCoins(toNano('500')).storeUint(50, 16).storeUint(0, 16)
            .storeCoins(toNano('300')).storeCoins(0).storeUint(0, 32)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: mint2 });
    }
    
    // ===== BORROW/REPAY TEST =====
    if (step === 'borrow') {
        console.log('Wallet1 borrowing 200 tokens...');
        const body = beginCell()
            .storeUint(0x82, 32).storeUint(Date.now(), 64)
            .storeCoins(toNano('200'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'repay') {
        console.log('Wallet1 repaying 200 tokens...');
        const body = beginCell()
            .storeUint(0x83, 32).storeUint(Date.now(), 64)
            .storeCoins(toNano('200'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    // ===== COLLECTOR TEST =====
    if (step === 'create_debtor') {
        // Create fake debtor with overdue loan
        const debtor = Address.parse('EQAAAABwyv66vgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-M');
        const pastDue = Math.floor(Date.now() / 1000) - 60 * 86400;
        console.log('Creating debtor2 with 500 token overdue loan...');
        const body = beginCell()
            .storeUint(0x11, 32).storeUint(Date.now(), 64)
            .storeAddress(debtor)
            .storeCoins(toNano('100')).storeUint(10, 16).storeUint(0, 16)
            .storeCoins(toNano('200')).storeCoins(toNano('500')).storeUint(pastDue, 32)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'buy_debt') {
        const debtor = Address.parse('EQAAAABwyv66vgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-M');
        console.log('Wallet1 buying debt for 50 tokens (10%)...');
        const body = beginCell()
            .storeUint(0x90, 32).storeUint(Date.now(), 64)
            .storeAddress(debtor)
            .storeCoins(toNano('50'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'sell_debt') {
        // Collector (wallet1) sells debt to buyer (wallet2)
        const debtor = Address.parse('EQAAAABwyv66vgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-M');
        console.log('Wallet1 selling debt to wallet2 for 200 tokens...');
        const body = beginCell()
            .storeUint(0x91, 32).storeUint(Date.now(), 64)
            .storeAddress(debtor)
            .storeCoins(toNano('200'))
            .storeAddress(wallet2)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    // ===== MENTOR TEST =====
    if (step === 'set_mentor_w2') {
        // Send from wallet2 to set wallet1 as mentor
        console.log('Wallet2 setting wallet1 as mentor...');
        
        const keyPair2 = await mnemonicToPrivateKey(MNEMONIC2.split(' '));
        const w2contract = await getWallet2();
        const w2opened = provider.api().open(w2contract);
        
        const body = beginCell()
            .storeUint(0xA0, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet1)
            .endCell();
        
        const seqno = await w2opened.getSeqno();
        await w2opened.sendTransfer({
            secretKey: keyPair2.secretKey,
            seqno,
            messages: [internal({ to: shardV8, value: toNano('0.02'), body })],
        });
        console.log('Sent from wallet2!');
    }
    
    // ===== GOVERNANCE TEST =====
    if (step === 'propose') {
        // Propose changing score_per_repay from 5 to 6 (+20%)
        console.log('Proposing: score_per_repay 5 -> 6...');
        const body = beginCell()
            .storeUint(0xD1, 32).storeUint(Date.now(), 64)
            .storeUint(1, 8)   // param 1 = score_per_repay
            .storeUint(6, 16)  // new value
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'vote') {
        console.log('Wallet1 voting YES...');
        const body = beginCell()
            .storeUint(0xD2, 32).storeUint(Date.now(), 64)
            .storeUint(1, 1)  // support = yes
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'execute') {
        console.log('Executing pending change...');
        const body = beginCell()
            .storeUint(0xD3, 32).storeUint(Date.now(), 64)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'pause') {
        console.log('Emergency pause...');
        const body = beginCell()
            .storeUint(0xDF, 32).storeUint(Date.now(), 64)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'unpause') {
        console.log('Emergency unpause...');
        const body = beginCell()
            .storeUint(0xDE, 32).storeUint(Date.now(), 64)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'remove_mentee') {
        // Wallet1 (mentor) removes wallet2 (mentee)
        console.log('Wallet1 removing wallet2 as mentee...');
        const body = beginCell()
            .storeUint(0xA1, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet2)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'setup_settlement') {
        // Make wallet2 a debtor with wallet1 as collector
        const pastDue = Math.floor(Date.now() / 1000) - 60 * 86400;
        console.log('Setting up wallet2 as debtor with overdue loan...');
        const body = beginCell()
            .storeUint(0x11, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet2)
            .storeCoins(toNano('500')).storeUint(10, 16).storeUint(0, 16)
            .storeCoins(toNano('200')).storeCoins(toNano('300')).storeUint(pastDue, 32)
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'buy_w2_debt') {
        console.log('Wallet1 buying wallet2 debt...');
        const body = beginCell()
            .storeUint(0x90, 32).storeUint(Date.now(), 64)
            .storeAddress(wallet2)
            .storeCoins(toNano('30'))  // 10% of 300
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (step === 'settlement_w2') {
        // Wallet2 pays settlement to collector (wallet1)
        console.log('Wallet2 paying settlement...');
        
        const keyPair2 = await mnemonicToPrivateKey(MNEMONIC2.split(' '));
        const w2contract = await getWallet2();
        const w2opened = provider.api().open(w2contract);
        
        // Settlement min 50% = 150 tokens
        const body = beginCell()
            .storeUint(0x92, 32).storeUint(Date.now(), 64)
            .storeCoins(toNano('200'))  // pay 200 (>50%)
            .endCell();
        
        const seqno = await w2opened.getSeqno();
        await w2opened.sendTransfer({
            secretKey: keyPair2.secretKey,
            seqno,
            messages: [internal({ to: shardV8, value: toNano('0.02'), body })],
        });
        console.log('Settlement sent from wallet2!');
    }
    
    // ===== CHECK STATE =====
    if (step === 'check') {
        const debtor = Address.parse('EQAAAAAL3q2-7wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAyF');
        
        const r1 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_user?args=${wallet1.toRawString()}`);
        const d1 = await r1.json();
        console.log('Wallet1:', d1.stack?.map((s: any) => BigInt(s.num).toString()));
        
        const r2 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_user?args=${wallet2.toRawString()}`);
        const d2 = await r2.json();
        console.log('Wallet2:', d2.stack?.map((s: any) => BigInt(s.num).toString()));
        
        const r3 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_user?args=${debtor.toRawString()}`);
        const d3 = await r3.json();
        console.log('Debtor:', d3.stack?.map((s: any) => BigInt(s.num).toString()));
        
        const r4 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_pending`);
        const d4 = await r4.json();
        console.log('Pending:', d4.stack?.map((s: any) => BigInt(s.num).toString()));
        
        const r5 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_config`);
        const d5 = await r5.json();
        console.log('Config:', d5.stack?.map((s: any) => BigInt(s.num).toString()));
    }
    
    console.log('Done!');
}
