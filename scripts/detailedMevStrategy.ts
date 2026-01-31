import { Address } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         ДЕТАЛЬНЫЙ АНАЛИЗ ПРИБЫЛЬНЫХ MEV БОТОВ                 ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Прибыльные боты
    const profitableBots = [
        {addr: "EQBTrdcnXvdyDyKk37sVEaDFjnveqT131bPlWQgEzeLIQtVS", name: "Bot #1 (4928 TON)"},
        {addr: "EQBO7JIbnU1WoNlGdgFtScJrObHXkBp-FT5mAz8UagiG9KQR", name: "Bot #2 (Multi-token)"},
        {addr: "EQChVWhcwvtaSX0ukfOSnS8VGu42moMgHImr_faVzdmMoRsa", name: "Bot #3 (UTYA trader)"},
    ];
    
    for (const bot of profitableBots) {
        console.log(`\n${"═".repeat(65)}`);
        console.log(`  ${bot.name}`);
        console.log(`  ${bot.addr}`);
        console.log(`${"═".repeat(65)}\n`);
        
        // Инфо
        const accResp = await fetch(`https://tonapi.io/v2/accounts/${bot.addr}`);
        const acc = await accResp.json();
        console.log(`Баланс: ${((acc.balance || 0)/1e9).toLocaleString()} TON`);
        console.log(`Тип: ${acc.interfaces?.join(', ') || 'wallet'}`);
        
        // Jettons
        const jResp = await fetch(`https://tonapi.io/v2/accounts/${bot.addr}/jettons`);
        const jettons = await jResp.json();
        console.log(`\nJetton holdings:`);
        for (const j of (jettons.balances || []).slice(0, 5)) {
            const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
            if (bal > 1) {
                console.log(`  ${j.jetton.symbol}: ${bal.toLocaleString()}`);
            }
        }
        
        // События - детальный анализ свапов
        const evResp = await fetch(`https://tonapi.io/v2/accounts/${bot.addr}/events?limit=100`);
        const events = await evResp.json();
        
        // Собираем статистику по свапам
        const swapStats = {
            total: 0,
            tonIn: 0,
            tonOut: 0,
            byToken: new Map<string, {buys: number, sells: number, volume: number}>()
        };
        
        const swapHistory: Array<{
            time: number;
            tokenIn: string;
            tokenOut: string;
            amountIn: number;
            amountOut: number;
        }> = [];
        
        for (const event of events.events || []) {
            for (const action of event.actions || []) {
                if (action.type === 'JettonSwap') {
                    const s = action.JettonSwap;
                    swapStats.total++;
                    
                    const tokenIn = s.jetton_master_in?.symbol || 'TON';
                    const tokenOut = s.jetton_master_out?.symbol || 'TON';
                    const amtIn = parseInt(s.amount_in || '0') / Math.pow(10, s.jetton_master_in?.decimals || 9);
                    const amtOut = parseInt(s.amount_out || '0') / Math.pow(10, s.jetton_master_out?.decimals || 9);
                    
                    if (s.ton_in) swapStats.tonIn += parseInt(s.ton_in);
                    if (s.ton_out) swapStats.tonOut += parseInt(s.ton_out);
                    
                    // Статистика по токенам
                    if (!swapStats.byToken.has(tokenIn)) {
                        swapStats.byToken.set(tokenIn, {buys: 0, sells: 0, volume: 0});
                    }
                    if (!swapStats.byToken.has(tokenOut)) {
                        swapStats.byToken.set(tokenOut, {buys: 0, sells: 0, volume: 0});
                    }
                    swapStats.byToken.get(tokenIn)!.sells++;
                    swapStats.byToken.get(tokenOut)!.buys++;
                    
                    swapHistory.push({
                        time: event.timestamp,
                        tokenIn, tokenOut, amountIn: amtIn, amountOut: amtOut
                    });
                }
            }
        }
        
        console.log(`\n📊 СТАТИСТИКА СВАПОВ:`);
        console.log(`  Всего свапов: ${swapStats.total}`);
        console.log(`  TON потрачено: ${(swapStats.tonIn/1e9).toFixed(2)}`);
        console.log(`  TON получено: ${(swapStats.tonOut/1e9).toFixed(2)}`);
        console.log(`  Чистый P&L (TON): ${((swapStats.tonOut - swapStats.tonIn)/1e9).toFixed(2)}`);
        
        console.log(`\n📈 АКТИВНОСТЬ ПО ТОКЕНАМ:`);
        const sortedTokens = Array.from(swapStats.byToken.entries())
            .sort((a, b) => (b[1].buys + b[1].sells) - (a[1].buys + a[1].sells));
        
        for (const [token, stats] of sortedTokens.slice(0, 5)) {
            console.log(`  ${token}: ${stats.buys} покупок, ${stats.sells} продаж`);
        }
        
        // Анализ паттерна
        console.log(`\n🎯 АНАЛИЗ СТРАТЕГИИ:`);
        
        // Проверяем sandwich паттерн
        let sandwichCount = 0;
        for (let i = 0; i < swapHistory.length - 1; i++) {
            const curr = swapHistory[i];
            const next = swapHistory[i + 1];
            
            // Sandwich: buy token X, потом sell token X в короткий промежуток
            if (curr.tokenOut === next.tokenIn && 
                Math.abs(curr.time - next.time) < 60) {
                sandwichCount++;
            }
        }
        
        if (sandwichCount > 3) {
            console.log(`  ⚠️ SANDWICH PATTERN: ${sandwichCount} потенциальных атак`);
            console.log(`     Бот покупает токен и быстро продаёт`);
        }
        
        // Проверяем арбитраж
        const uniqueTokens = swapStats.byToken.size;
        if (uniqueTokens > 3) {
            console.log(`  🔄 MULTI-TOKEN ARBITRAGE: торгует ${uniqueTokens} токенами`);
        }
        
        // Проверяем направленную торговлю
        for (const [token, stats] of swapStats.byToken.entries()) {
            if (stats.buys > stats.sells * 2) {
                console.log(`  📈 ACCUMULATING ${token}: ${stats.buys} покупок vs ${stats.sells} продаж`);
            } else if (stats.sells > stats.buys * 2) {
                console.log(`  📉 DUMPING ${token}: ${stats.sells} продаж vs ${stats.buys} покупок`);
            }
        }
        
        // Последние 5 свапов
        console.log(`\n📜 ПОСЛЕДНИЕ СВАПЫ:`);
        for (const swap of swapHistory.slice(0, 5)) {
            const date = new Date(swap.time * 1000).toLocaleString();
            console.log(`  ${swap.tokenIn} ${swap.amountIn.toFixed(2)} → ${swap.tokenOut} ${swap.amountOut.toFixed(2)}`);
        }
        
        // Оценка прибыльности
        const profit = (swapStats.tonOut - swapStats.tonIn) / 1e9;
        const balance = (acc.balance || 0) / 1e9;
        
        console.log(`\n💰 ОЦЕНКА ПРИБЫЛЬНОСТИ:`);
        console.log(`  P&L от свапов: ${profit.toFixed(2)} TON`);
        console.log(`  Текущий баланс: ${balance.toFixed(2)} TON`);
        
        if (balance > 100) {
            console.log(`  ✅ ВЫСОКОПРИБЫЛЬНЫЙ БОТ`);
        } else if (profit > 0) {
            console.log(`  ✅ ПРИБЫЛЬНЫЙ (выводит на другой кошелёк)`);
        }
    }
}

main().catch(console.error);
