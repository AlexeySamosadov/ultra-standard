import { Address } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         DEEP MEV BOT ANALYSIS - PROFIT TRACKING               ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Стратегия: найдём кошельки которые:
    // 1. Отправляют tips в SOVA
    // 2. Имеют большой баланс или объём
    // 3. Взаимодействуют с DEX
    
    const SOVA_TIP = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    // Получаем все tips за последнее время
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SOVA_TIP}/transactions?limit=300`);
    const txData = await txResp.json();
    
    // Собираем уникальных отправителей и их статистику
    const senders: Record<string, {tips: number, totalTipped: number}> = {};
    
    for (const tx of txData.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        const value = tx.in_msg?.value || 0;
        
        if (sender && value > 30000000) { // > 0.03 TON
            if (!senders[sender]) senders[sender] = {tips: 0, totalTipped: 0};
            senders[sender].tips++;
            senders[sender].totalTipped += value;
        }
    }
    
    console.log(`Found ${Object.keys(senders).length} unique tip senders\n`);
    
    // Сортируем по количеству tips
    const sortedSenders = Object.entries(senders)
        .sort((a, b) => b[1].tips - a[1].tips)
        .slice(0, 15);
    
    console.log("TOP TIP SENDERS (most active MEV bots):\n");
    
    const mevBots: Array<{
        address: string;
        tips: number;
        totalTipped: number;
        balance: number;
        type: string;
        usdtBalance: number;
        profitEstimate: number;
    }> = [];
    
    for (const [sender, stats] of sortedSenders) {
        try {
            const friendly = Address.parseRaw(sender).toString();
            
            // Получаем инфо
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            
            // Jettons
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
            const jettons = await jResp.json();
            
            let usdtBalance = 0;
            for (const j of jettons.balances || []) {
                if (j.jetton.symbol === 'USD₮') {
                    usdtBalance = parseInt(j.balance) / 1e6;
                }
            }
            
            const balance = (acc.balance || 0) / 1e9;
            const type = acc.interfaces?.[0] || 'wallet';
            
            // Оценка прибыли: если бот платит tips, он должен зарабатывать больше
            // Типичный ROI для MEV: 2-10x от tips
            const profitEstimate = stats.totalTipped / 1e9 * 5; // 5x от tips
            
            mevBots.push({
                address: friendly,
                tips: stats.tips,
                totalTipped: stats.totalTipped / 1e9,
                balance,
                type,
                usdtBalance,
                profitEstimate
            });
            
        } catch {}
    }
    
    // Сортируем по предполагаемой прибыли
    mevBots.sort((a, b) => b.profitEstimate - a.profitEstimate);
    
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (let i = 0; i < Math.min(10, mevBots.length); i++) {
        const bot = mevBots[i];
        console.log(`#${i + 1} ${bot.address}`);
        console.log(`   Tips sent: ${bot.tips}`);
        console.log(`   Total tipped: ${bot.totalTipped.toFixed(3)} TON`);
        console.log(`   Current balance: ${bot.balance.toFixed(2)} TON`);
        if (bot.usdtBalance > 0) {
            console.log(`   USDT balance: ${bot.usdtBalance.toLocaleString()}`);
        }
        console.log(`   Type: ${bot.type}`);
        console.log(`   Est. profit (5x tips): ${bot.profitEstimate.toFixed(2)} TON`);
        console.log();
    }
    
    // Детальный анализ топ-3
    console.log("\n╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              DETAILED STRATEGY ANALYSIS                        ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (const bot of mevBots.slice(0, 3)) {
        console.log(`\n${"═".repeat(60)}`);
        console.log(`BOT: ${bot.address}`);
        console.log(`${"═".repeat(60)}\n`);
        
        // Получаем транзакции
        const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${bot.address}/transactions?limit=30`);
        const txData = await txResp.json();
        
        // Анализируем паттерн
        const actions: string[] = [];
        const destinations = new Map<string, {count: number, type: string}>();
        
        for (const tx of txData.transactions || []) {
            for (const out of tx.out_msgs || []) {
                const dest = out.destination?.address;
                const value = out.value || 0;
                
                if (dest) {
                    const destFriendly = Address.parseRaw(dest).toString();
                    
                    // Определяем тип
                    let destType = "unknown";
                    try {
                        const destResp = await fetch(`https://tonapi.io/v2/accounts/${destFriendly}`);
                        const destAcc = await destResp.json();
                        destType = destAcc.name || destAcc.interfaces?.[0] || "wallet";
                    } catch {}
                    
                    const key = destFriendly.slice(0, 30);
                    if (!destinations.has(key)) {
                        destinations.set(key, {count: 0, type: destType});
                    }
                    destinations.get(key)!.count++;
                    
                    // Записываем действие
                    if (destType.includes('stonfi') || destType.includes('dedust')) {
                        actions.push(`SWAP on ${destType}`);
                    } else if (dest.includes('4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a')) {
                        actions.push('TIP to SOVA');
                    } else if (destType.includes('jetton')) {
                        actions.push(`JETTON transfer`);
                    }
                }
            }
        }
        
        // Выводим стратегию
        console.log("Interaction pattern:");
        const sortedDest = Array.from(destinations.entries())
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 5);
        
        for (const [dest, data] of sortedDest) {
            console.log(`  ${data.count}x → ${data.type}`);
        }
        
        // Уникальные действия
        const uniqueActions = [...new Set(actions)];
        console.log(`\nActions detected:`);
        for (const action of uniqueActions.slice(0, 5)) {
            console.log(`  • ${action}`);
        }
        
        // Определяем стратегию
        console.log(`\n📊 STRATEGY ANALYSIS:`);
        
        const hasSova = actions.some(a => a.includes('SOVA'));
        const hasSwap = actions.some(a => a.includes('SWAP'));
        const hasJetton = actions.some(a => a.includes('JETTON'));
        
        if (hasSova && hasSwap) {
            console.log("   Type: SANDWICH / ARBITRAGE BOT");
            console.log("   • Pays SOVA for bundle ordering");
            console.log("   • Executes swaps on DEX");
            console.log("   • Likely front-running user transactions");
        } else if (hasSova && hasJetton) {
            console.log("   Type: JETTON MEV BOT");
            console.log("   • Pays SOVA for priority");
            console.log("   • Manipulates jetton transfers");
        } else if (hasSova) {
            console.log("   Type: GENERIC MEV BOT");
            console.log("   • Uses SOVA for transaction ordering");
        } else {
            console.log("   Type: UNKNOWN");
        }
    }
}

main().catch(console.error);
