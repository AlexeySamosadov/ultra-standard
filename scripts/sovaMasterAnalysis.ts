import { Address } from "@ton/ton";

async function main() {
    // SOVA главный кошелёк - это и есть MEV операция!
    const SOVA = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         SOVA MASTER WALLET - THE REAL MEV OPERATION           ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Account info
    const accResp = await fetch(`https://tonapi.io/v2/accounts/${SOVA}`);
    const acc = await accResp.json();
    
    console.log(`Address: ${SOVA}`);
    console.log(`Balance: ${(acc.balance/1e9).toLocaleString()} TON`);
    console.log(`Type: ${acc.interfaces?.join(', ')}`);
    
    // Jettons
    const jResp = await fetch(`https://tonapi.io/v2/accounts/${SOVA}/jettons`);
    const jettons = await jResp.json();
    
    console.log(`\nJetton Holdings:`);
    let totalUsdValue = 0;
    for (const j of jettons.balances || []) {
        const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
        if (bal > 1) {
            console.log(`  ${j.jetton.symbol}: ${bal.toLocaleString()}`);
            if (j.jetton.symbol === 'USD₮') totalUsdValue = bal;
        }
    }
    
    console.log(`\nTotal estimated value: $${(totalUsdValue + acc.balance/1e9 * 5.5).toLocaleString()}`);
    
    // Транзакции - анализ потоков
    console.log(`\n${"═".repeat(60)}`);
    console.log(`TRANSACTION FLOW ANALYSIS`);
    console.log(`${"═".repeat(60)}\n`);
    
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SOVA}/transactions?limit=100`);
    const txData = await txResp.json();
    
    let totalIn = 0;
    let totalOut = 0;
    let tipCount = 0;
    let withdrawCount = 0;
    
    const inSources = new Map<string, number>();
    const outDests = new Map<string, number>();
    
    for (const tx of txData.transactions || []) {
        // Входящие
        const inVal = tx.in_msg?.value || 0;
        const inSrc = tx.in_msg?.source?.address;
        
        if (inVal > 0) {
            totalIn += inVal;
            if (inVal < 100000000) tipCount++; // < 0.1 TON = tip
            
            if (inSrc) {
                inSources.set(inSrc.slice(0, 20), (inSources.get(inSrc.slice(0, 20)) || 0) + inVal);
            }
        }
        
        // Исходящие
        for (const out of tx.out_msgs || []) {
            const outVal = out.value || 0;
            const outDest = out.destination?.address;
            
            if (outVal > 0) {
                totalOut += outVal;
                if (outVal > 100000000) withdrawCount++; // > 0.1 TON = withdrawal
                
                if (outDest) {
                    outDests.set(outDest.slice(0, 20), (outDests.get(outDest.slice(0, 20)) || 0) + outVal);
                }
            }
        }
    }
    
    console.log(`Total IN:  ${(totalIn/1e9).toFixed(2)} TON (${tipCount} tips)`);
    console.log(`Total OUT: ${(totalOut/1e9).toFixed(2)} TON (${withdrawCount} withdrawals)`);
    console.log(`Net:       ${((totalIn - totalOut)/1e9).toFixed(2)} TON`);
    
    // Топ источники
    console.log(`\nTop income sources:`);
    const sortedIn = Array.from(inSources.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    for (const [src, val] of sortedIn) {
        console.log(`  ${src}...: ${(val/1e9).toFixed(3)} TON`);
    }
    
    // Топ получатели
    console.log(`\nTop withdrawal destinations:`);
    const sortedOut = Array.from(outDests.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    for (const [dest, val] of sortedOut) {
        console.log(`  ${dest}...: ${(val/1e9).toFixed(3)} TON`);
    }
    
    // Вывод
    console.log(`\n${"═".repeat(60)}`);
    console.log(`CONCLUSION`);
    console.log(`${"═".repeat(60)}\n`);
    
    console.log(`SOVA operates as MEV infrastructure provider:`);
    console.log(`  • Collects tips from MEV bots (~0.047 TON each)`);
    console.log(`  • Guarantees transaction ordering in blocks`);
    console.log(`  • Accumulated: ~$${totalUsdValue.toLocaleString()} USDT + ${(acc.balance/1e9).toFixed(0)} TON`);
    console.log(`  • Uses highload wallet for mass operations`);
    console.log(`\nMEV bots using SOVA:`);
    console.log(`  • Pay tips for priority ordering`);
    console.log(`  • Execute sandwich attacks`);
    console.log(`  • Keep 0 balance (withdraw profits immediately)`);
    console.log(`  • Use jetton wallets as intermediaries`);
    
    // Оценка дохода SOVA
    const dailyTips = tipCount * 24 / 100 * 0.047; // экстраполяция
    console.log(`\nEstimated SOVA daily income: ~${dailyTips.toFixed(0)} TON (~$${(dailyTips * 5.5).toFixed(0)})`);
}

main().catch(console.error);
