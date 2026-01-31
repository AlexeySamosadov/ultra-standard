import { Address } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         ПОИСК СТАБИЛЬНЫХ MEV СТРАТЕГИЙ                        ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Ищем ботов которые торгуют ТОЛЬКО стейблы и TON
    const STONFI = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    // Собираем трейдеров
    const resp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${STONFI}/transactions?limit=500`);
    const data = await resp.json();
    
    const traders = new Map<string, {swaps: number, pairs: Set<string>}>();
    
    for (const tx of data.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        if (sender) {
            if (!traders.has(sender)) traders.set(sender, {swaps: 0, pairs: new Set()});
            traders.get(sender)!.swaps++;
        }
    }
    
    console.log(`Найдено ${traders.size} трейдеров\n`);
    
    // Анализируем каждого на стабильность
    const stableTraders: Array<{
        addr: string;
        balance: number;
        swaps: number;
        stableOnly: boolean;
        tokens: string[];
    }> = [];
    
    let analyzed = 0;
    for (const [addr, stats] of traders) {
        if (stats.swaps < 5) continue;
        analyzed++;
        if (analyzed > 20) break;
        
        try {
            const friendly = Address.parseRaw(addr).toString();
            
            // Пропускаем пулы
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            if (acc.interfaces?.some((i: string) => i.includes('pool'))) continue;
            
            // Получаем события
            const evResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/events?limit=50`);
            const events = await evResp.json();
            
            const tokens = new Set<string>();
            let stableSwaps = 0;
            let totalSwaps = 0;
            
            for (const event of events.events || []) {
                for (const action of event.actions || []) {
                    if (action.type === 'JettonSwap') {
                        totalSwaps++;
                        const s = action.JettonSwap;
                        const tokenIn = s.jetton_master_in?.symbol || 'TON';
                        const tokenOut = s.jetton_master_out?.symbol || 'TON';
                        
                        tokens.add(tokenIn);
                        tokens.add(tokenOut);
                        
                        // Стабильные пары: TON, USD₮, USDC, pTON
                        const stableTokens = ['TON', 'USD₮', 'USDC', 'pTON', 'jUSDT', 'jUSDC'];
                        if (stableTokens.includes(tokenIn) && stableTokens.includes(tokenOut)) {
                            stableSwaps++;
                        }
                    }
                }
            }
            
            const stableRatio = totalSwaps > 0 ? stableSwaps / totalSwaps : 0;
            
            if (stableRatio > 0.5 && (acc.balance || 0) > 10e9) {
                stableTraders.push({
                    addr: friendly,
                    balance: (acc.balance || 0) / 1e9,
                    swaps: totalSwaps,
                    stableOnly: stableRatio > 0.8,
                    tokens: Array.from(tokens)
                });
            }
        } catch {}
    }
    
    // Сортируем по балансу
    stableTraders.sort((a, b) => b.balance - a.balance);
    
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  ТРЕЙДЕРЫ СО СТАБИЛЬНЫМИ СТРАТЕГИЯМИ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (const t of stableTraders.slice(0, 5)) {
        console.log(`${t.addr}`);
        console.log(`  Баланс: ${t.balance.toFixed(2)} TON`);
        console.log(`  Свапов: ${t.swaps}`);
        console.log(`  Только стейблы: ${t.stableOnly ? 'ДА ✅' : 'НЕТ'}`);
        console.log(`  Токены: ${t.tokens.join(', ')}`);
        console.log();
    }
    
    // Анализ стабильных стратегий
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  СТАБИЛЬНЫЕ MEV СТРАТЕГИИ НА TON");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    console.log("1️⃣  TON/USD₮ АРБИТРАЖ МЕЖДУ DEX");
    console.log("   • STON.fi vs DeDust - разные цены");
    console.log("   • Покупаешь где дешевле, продаёшь где дороже");
    console.log("   • Спред обычно 0.1-0.5%");
    console.log("   • Риск: комиссии могут съесть прибыль");
    console.log();
    
    console.log("2️⃣  STABLECOIN АРБИТРАЖ");
    console.log("   • USD₮ vs jUSDT vs USDC");
    console.log("   • Должны стоить одинаково, но бывают отклонения");
    console.log("   • Низкий риск, низкая прибыль");
    console.log();
    
    console.log("3️⃣  SANDWICH НА КРУПНЫХ СВАПАХ");
    console.log("   • Мониторинг mempool через SOVA");
    console.log("   • Front-run крупный swap");
    console.log("   • Стабильно если есть объём");
    console.log("   • Нужен капитал + SOVA подписка");
    console.log();
    
    console.log("4️⃣  ЛИКВИДАЦИИ В LENDING");
    console.log("   • Мониторинг позиций в EVAA/других");
    console.log("   • Ликвидация = гарантированная прибыль");
    console.log("   • Конкуренция высокая");
}

main().catch(console.error);
