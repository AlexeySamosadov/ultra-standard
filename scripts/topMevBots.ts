import { Address } from "@ton/ton";

async function main() {
    const SOVA_TIP = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    console.log("=== FINDING TOP PROFITABLE MEV BOTS ===\n");
    
    // Собираем всех отправителей tips
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SOVA_TIP}/transactions?limit=200`);
    const txData = await txResp.json();
    
    const senders = new Set<string>();
    for (const tx of txData.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        if (sender) senders.add(sender);
    }
    
    console.log(`Found ${senders.size} unique MEV bots\n`);
    
    // Анализируем каждого бота
    const botStats: Array<{
        address: string;
        friendly: string;
        balance: number;
        tipsSent: number;
        totalVolume: number;
        profit: number;
        txCount: number;
        jettons: string[];
    }> = [];
    
    let i = 0;
    for (const sender of senders) {
        i++;
        if (i > 30) break; // Лимит для скорости
        
        try {
            const friendly = Address.parseRaw(sender).toString();
            
            // Получаем инфо об аккаунте
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            
            if (!acc.balance) continue;
            
            // Получаем jettons
            const jettonsResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
            const jettons = await jettonsResp.json();
            const jettonList = (jettons.balances || [])
                .filter((j: any) => parseInt(j.balance) > 0)
                .map((j: any) => `${j.jetton.symbol}: ${(parseInt(j.balance) / Math.pow(10, j.jetton.decimals)).toFixed(2)}`);
            
            // Получаем транзакции для анализа объёма
            const txResp2 = await fetch(`https://tonapi.io/v2/blockchain/accounts/${friendly}/transactions?limit=50`);
            const txData2 = await txResp2.json();
            
            let totalVolume = 0;
            let tipsSent = 0;
            
            for (const tx of txData2.transactions || []) {
                // Считаем исходящий объём
                for (const out of tx.out_msgs || []) {
                    const value = out.value || 0;
                    totalVolume += value;
                    
                    // Проверяем tips к SOVA
                    if (out.destination?.address === "0:4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a2e6dcb3630ddbe78b3ccad00") {
                        tipsSent++;
                    }
                }
            }
            
            botStats.push({
                address: sender,
                friendly,
                balance: acc.balance / 1e9,
                tipsSent,
                totalVolume: totalVolume / 1e9,
                profit: acc.balance / 1e9, // Баланс как прокси для прибыли
                txCount: txData2.transactions?.length || 0,
                jettons: jettonList
            });
            
            process.stdout.write(`\rAnalyzed ${i}/${Math.min(senders.size, 30)} bots...`);
        } catch (e) {}
    }
    
    console.log("\n");
    
    // Сортируем по балансу (прокси для прибыльности)
    botStats.sort((a, b) => b.balance - a.balance);
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              TOP 10 PROFITABLE MEV BOTS                       ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (let i = 0; i < Math.min(10, botStats.length); i++) {
        const bot = botStats[i];
        console.log(`#${i + 1} ${bot.friendly}`);
        console.log(`   Balance: ${bot.balance.toFixed(2)} TON`);
        console.log(`   Tips sent: ${bot.tipsSent}`);
        console.log(`   Volume (50 tx): ${bot.totalVolume.toFixed(2)} TON`);
        if (bot.jettons.length > 0) {
            console.log(`   Jettons: ${bot.jettons.slice(0, 3).join(', ')}`);
        }
        console.log();
    }
    
    // Возвращаем топ-3 для детального анализа
    return botStats.slice(0, 3).map(b => b.friendly);
}

main().then(top3 => {
    console.log("TOP 3 FOR DETAILED ANALYSIS:");
    top3.forEach((addr, i) => console.log(`${i + 1}. ${addr}`));
}).catch(console.error);
