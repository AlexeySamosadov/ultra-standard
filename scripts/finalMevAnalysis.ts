import { Address } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         FINAL MEV BOT ANALYSIS - REAL STRATEGIES              ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Главный SOVA tip address
    const SOVA_TIP_RAW = "0:4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a2e6dcb3630ddbe78b3ccad00";
    const SOVA_TIP = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    // Получаем транзакции SOVA
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SOVA_TIP}/transactions?limit=200`);
    const txData = await txResp.json();
    
    // Собираем отправителей (исключая сам SOVA)
    const tipSenders = new Map<string, number>();
    
    for (const tx of txData.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        const value = tx.in_msg?.value || 0;
        
        if (sender && value > 30000000 && sender !== SOVA_TIP_RAW) {
            tipSenders.set(sender, (tipSenders.get(sender) || 0) + 1);
        }
    }
    
    // Для каждого отправителя найдём его owner (если это jetton wallet)
    const realBots = new Map<string, {tips: number, jettonWallets: string[]}>();
    
    console.log(`Analyzing ${tipSenders.size} tip senders...\n`);
    
    let processed = 0;
    for (const [sender, tips] of tipSenders) {
        processed++;
        if (processed > 50) break;
        
        try {
            const friendly = Address.parseRaw(sender).toString();
            
            // Проверяем тип
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            
            if (acc.interfaces?.includes('jetton_wallet_governed') || 
                acc.interfaces?.includes('jetton_wallet')) {
                // Это jetton wallet - найдём owner
                const dataResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${friendly}/methods/get_wallet_data`);
                const data = await dataResp.json();
                
                if (data.decoded?.owner) {
                    const owner = data.decoded.owner;
                    if (!realBots.has(owner)) {
                        realBots.set(owner, {tips: 0, jettonWallets: []});
                    }
                    realBots.get(owner)!.tips += tips;
                    realBots.get(owner)!.jettonWallets.push(friendly);
                }
            } else {
                // Это обычный кошелёк - сам бот
                if (!realBots.has(sender)) {
                    realBots.set(sender, {tips: 0, jettonWallets: []});
                }
                realBots.get(sender)!.tips += tips;
            }
        } catch {}
        
        process.stdout.write(`\rProcessed ${processed}/${Math.min(tipSenders.size, 50)}...`);
    }
    
    console.log("\n\n");
    
    // Сортируем по tips
    const sortedBots = Array.from(realBots.entries())
        .filter(([addr, _]) => addr !== SOVA_TIP_RAW) // Исключаем SOVA
        .sort((a, b) => b[1].tips - a[1].tips)
        .slice(0, 10);
    
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("                    TOP 10 REAL MEV BOTS");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (let i = 0; i < sortedBots.length; i++) {
        const [addr, data] = sortedBots[i];
        const friendly = Address.parseRaw(addr).toString();
        
        console.log(`\n#${i + 1} ${friendly}`);
        console.log(`   Tips sent: ${data.tips}`);
        console.log(`   Jetton wallets: ${data.jettonWallets.length}`);
        
        // Получаем баланс
        try {
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            console.log(`   Balance: ${((acc.balance || 0)/1e9).toFixed(2)} TON`);
            console.log(`   Type: ${acc.interfaces?.join(', ') || 'wallet'}`);
            if (acc.name) console.log(`   Name: ${acc.name}`);
            
            // Jettons
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
            const jettons = await jResp.json();
            
            const holdings: string[] = [];
            for (const j of (jettons.balances || []).slice(0, 5)) {
                const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
                if (bal > 1) {
                    holdings.push(`${j.jetton.symbol}: ${bal.toLocaleString()}`);
                }
            }
            if (holdings.length > 0) {
                console.log(`   Holdings: ${holdings.join(', ')}`);
            }
            
            // Анализ транзакций
            const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${friendly}/transactions?limit=20`);
            const txData = await txResp.json();
            
            let swapCount = 0;
            let transferCount = 0;
            const interactedDex = new Set<string>();
            
            for (const tx of txData.transactions || []) {
                for (const out of tx.out_msgs || []) {
                    const dest = out.destination?.address;
                    if (dest) {
                        // Проверяем DEX
                        if (dest.includes('b77ddc8e5') || dest.includes('b113a994')) {
                            swapCount++;
                            interactedDex.add('STON.fi');
                        }
                        if (dest.includes('da4e56')) {
                            swapCount++;
                            interactedDex.add('DeDust');
                        }
                    }
                }
                transferCount++;
            }
            
            console.log(`   Recent swaps: ${swapCount}`);
            console.log(`   DEX used: ${Array.from(interactedDex).join(', ') || 'unknown'}`);
            
            // Определяем стратегию
            if (data.tips > 5 && swapCount > 3) {
                console.log(`   🎯 STRATEGY: Active sandwich/arbitrage bot`);
            } else if (data.tips > 2) {
                console.log(`   🎯 STRATEGY: MEV bot (low activity)`);
            }
            
        } catch (e) {
            console.log(`   Error: ${e}`);
        }
    }
    
    // Итоговая статистика
    console.log("\n\n═══════════════════════════════════════════════════════════════");
    console.log("                         SUMMARY");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    const totalTips = Array.from(realBots.values()).reduce((s, b) => s + b.tips, 0);
    console.log(`Total unique MEV bots: ${realBots.size}`);
    console.log(`Total tips analyzed: ${totalTips}`);
    console.log(`Avg tips per bot: ${(totalTips / realBots.size).toFixed(1)}`);
    console.log(`\nMEV Strategy on TON:`);
    console.log(`  1. Bot monitors mempool via SOVA API`);
    console.log(`  2. Detects profitable opportunity (large swap)`);
    console.log(`  3. Creates bundle: [front-run, victim, back-run]`);
    console.log(`  4. Pays ~0.047 TON tip to SOVA`);
    console.log(`  5. SOVA guarantees bundle order in block`);
    console.log(`  6. Profit from price manipulation`);
}

main().catch(console.error);
