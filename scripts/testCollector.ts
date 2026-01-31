import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

const SHARD = 'EQBQIjyTLOc2dW-QEfzUoHZCp1pcr7dvdYCbDSeKcsaSs1N5';

// Fake debtor address in shard 4 (same as our wallet)
const DEBTOR = 'EQAAAAAL3q2-7wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAyF';

export async function run(provider: NetworkProvider) {
    const shardV8 = Address.parse(SHARD);
    const wallet = provider.sender().address!;
    const debtor = Address.parse(DEBTOR);
    
    const step = process.env.STEP || '1';
    
    if (step === '1') {
        // Step 1: Setup - mint collector (us) with cscore 100, and debtor with overdue loan
        console.log('Step 1: Setting up collector and debtor...');
        
        // Mint ourselves as collector: 1000 tokens, bscore 50, cscore 100
        const collectorMint = beginCell()
            .storeUint(0x11, 32)
            .storeUint(Date.now(), 64)
            .storeAddress(wallet)
            .storeCoins(toNano('1000'))  // balance
            .storeUint(50, 16)           // bscore
            .storeUint(100, 16)          // cscore
            .storeCoins(toNano('500'))   // repaid
            .storeCoins(0)               // loan
            .storeUint(0, 32)            // due
            .endCell();
        
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: collectorMint });
        console.log('Collector minted!');
    }
    
    if (step === '2') {
        // Step 2: Create debtor with overdue loan (due in past = now - 60 days)
        console.log('Step 2: Creating debtor with overdue loan...');
        
        const pastDue = Math.floor(Date.now() / 1000) - 60 * 86400; // 60 days ago
        
        const debtorMint = beginCell()
            .storeUint(0x11, 32)
            .storeUint(Date.now(), 64)
            .storeAddress(debtor)
            .storeCoins(toNano('100'))   // balance
            .storeUint(10, 16)           // bscore (low)
            .storeUint(0, 16)            // cscore
            .storeCoins(toNano('200'))   // repaid
            .storeCoins(toNano('500'))   // loan (overdue!)
            .storeUint(pastDue, 32)      // due date in past
            .endCell();
        
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: debtorMint });
        console.log('Debtor with overdue loan created!');
    }
    
    if (step === '3') {
        // Step 3: Buy debt (collector buys debtor's debt)
        console.log('Step 3: Buying debt...');
        
        // Auction price after 60 days: starts 50%, min 10%, decay over 30 days
        // After 30+ days = 10% = 50 tokens
        const bid = toNano('50'); // 10% of 500
        
        const buyDebt = beginCell()
            .storeUint(0x90, 32)  // op::buy_debt
            .storeUint(Date.now(), 64)
            .storeAddress(debtor)
            .storeCoins(bid)
            .endCell();
        
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body: buyDebt });
        console.log('Buy debt tx sent!');
    }
    
    if (step === '4') {
        // Step 4: Check state
        console.log('Checking state...');
        
        const resp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_user?args=${debtor.toRawString()}`);
        const data = await resp.json();
        console.log('Debtor state:', data.stack?.map((s: any) => s.num));
        
        const resp2 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SHARD}/methods/get_user?args=${wallet.toRawString()}`);
        const data2 = await resp2.json();
        console.log('Collector state:', data2.stack?.map((s: any) => s.num));
    }
    
    if (step === '5') {
        // Step 5: Settlement - debtor pays collector
        // But we can't send from debtor... need to test differently
        // Let's test sell_debt instead - collector sells to a buyer
        console.log('Step 5: Testing settlement flow...');
        console.log('(Settlement requires debtor to send tx, skipping for now)');
    }
}
