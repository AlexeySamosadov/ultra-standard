import { Address } from "@ton/ton";

const BOT = "EQBO7JIbnU1WoNlGdgFtScJrObHXkBp-FT5mAz8UagiG9KQR";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║     ГЛУБОКИЙ АНАЛИЗ BOT #2 (+10,309 TON PROFIT)               ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Все события
    const evResp = await fetch(`https://tonapi.io/v2/accounts/${BOT}/events?limit=100`);
    const events = await evResp.json();
    
    // Собираем все свапы с деталями
    const swaps: Array<{
        time: number;
        tokenIn: string;
        tokenOut: string;
        amountIn: number;
        amountOut: number;
        dex: string;
        tonValue: number;
    }> = [];
    
    for (const event of events.events || []) {
        for (const action of event.actions || []) {
            if (action.type === 'JettonSwap') {
                const s = action.JettonSwap;
                swaps.push({
                    time: event.timestamp,
                    tokenIn: s.jetton_master_in?.symbol || 'TON',
                    tokenOut: s.jetton_master_out?.symbol || 'TON',
                    amountIn: parseInt(s.amount_in || '0') / Math.pow(10, s.jetton_master_in?.decimals || 9),
                    amountOut: parseInt(s.amount_out || '0') / Math.pow(10, s.jetton_master_out?.decimals || 9),
                    dex: s.dex || 'unknown',
                    tonValue: (parseInt(s.ton_in || '0') + parseInt(s.ton_out || '0')) / 1e9
                });
            }
        }
    }
    
    console.log(`Всего свапов: ${swaps.length}\n`);
    
    // Анализ по парам
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("                    ТОРГОВЫЕ ПАРЫ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    const pairs = new Map<string, {count: number, volumeIn: number, volumeOut: number}>();
    
    for (const swap of swaps) {
        const pair = `${swap.tokenIn} → ${swap.tokenOut}`;
        if (!pairs.has(pair)) pairs.set(pair, {count: 0, volumeIn: 0, volumeOut: 0});
        pairs.get(pair)!.count++;
        pairs.get(pair)!.volumeIn += swap.amountIn;
        pairs.get(pair)!.volumeOut += swap.amountOut;
    }
    
    const sortedPairs = Array.from(pairs.entries()).sort((a, b) => b[1].count - a[1].count);
    
    for (const [pair, stats] of sortedPairs) {
        console.log(`${pair}`);
        console.log(`  Сделок: ${stats.count}`);
        console.log(`  Объём: ${stats.volumeIn.toFixed(2)} → ${stats.volumeOut.toFixed(2)}`);
        console.log();
    }
    
    // Анализ временных паттернов
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("                    ВРЕМЕННЫЕ ПАТТЕРНЫ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // Группируем по часам
    const byHour = new Map<number, number>();
    for (const swap of swaps) {
        const hour = new Date(swap.time * 1000).getHours();
        byHour.set(hour, (byHour.get(hour) || 0) + 1);
    }
    
    console.log("Активность по часам (UTC):");
    const sortedHours = Array.from(byHour.entries()).sort((a, b) => b[1] - a[1]);
    for (const [hour, count] of sortedHours.slice(0, 5)) {
        console.log(`  ${hour}:00 - ${count} свапов`);
    }
    
    // Интервалы между свапами
    const intervals: number[] = [];
    for (let i = 1; i < swaps.length; i++) {
        intervals.push(swaps[i-1].time - swaps[i].time);
    }
    const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    console.log(`\nСредний интервал между свапами: ${(avgInterval / 60).toFixed(1)} минут`);
    
    // Быстрые серии (потенциальный sandwich)
    let fastSeries = 0;
    for (const interval of intervals) {
        if (interval < 30) fastSeries++; // меньше 30 секунд
    }
    console.log(`Быстрые серии (<30 сек): ${fastSeries}`);
    
    // Анализ прибыльности по токенам
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("                    P&L ПО ТОКЕНАМ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    const tokenPnL = new Map<string, {bought: number, sold: number, boughtTon: number, soldTon: number}>();
    
    for (const swap of swaps) {
        // Продали tokenIn
        if (!tokenPnL.has(swap.tokenIn)) {
            tokenPnL.set(swap.tokenIn, {bought: 0, sold: 0, boughtTon: 0, soldTon: 0});
        }
        tokenPnL.get(swap.tokenIn)!.sold += swap.amountIn;
        
        // Купили tokenOut
        if (!tokenPnL.has(swap.tokenOut)) {
            tokenPnL.set(swap.tokenOut, {bought: 0, sold: 0, boughtTon: 0, soldTon: 0});
        }
        tokenPnL.get(swap.tokenOut)!.bought += swap.amountOut;
    }
    
    for (const [token, stats] of tokenPnL.entries()) {
        const net = stats.bought - stats.sold;
        const emoji = net > 0 ? '📈' : '📉';
        console.log(`${emoji} ${token}: +${stats.bought.toFixed(2)} / -${stats.sold.toFixed(2)} = ${net > 0 ? '+' : ''}${net.toFixed(2)}`);
    }
    
    // Последовательности сделок (стратегия)
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("                    ПРИМЕРЫ СТРАТЕГИЙ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // Ищем циклы: A → B → A
    console.log("Арбитражные циклы (A → B → A):");
    for (let i = 0; i < swaps.length - 1; i++) {
        const s1 = swaps[i];
        const s2 = swaps[i + 1];
        
        // Цикл: купил X за Y, потом продал X за Y
        if (s1.tokenOut === s2.tokenIn && s1.tokenIn === s2.tokenOut) {
            const profit = s2.amountOut - s1.amountIn;
            const profitPct = (profit / s1.amountIn * 100).toFixed(2);
            console.log(`  ${s1.tokenIn} ${s1.amountIn.toFixed(2)} → ${s1.tokenOut} ${s1.amountOut.toFixed(2)} → ${s2.tokenOut} ${s2.amountOut.toFixed(2)}`);
            console.log(`    Profit: ${profit.toFixed(2)} ${s1.tokenIn} (${profitPct}%)`);
            console.log(`    Время: ${((s1.time - s2.time)).toFixed(0)} сек`);
            console.log();
        }
    }
    
    // Последние 10 свапов
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("                    ПОСЛЕДНИЕ 10 СВАПОВ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (const swap of swaps.slice(0, 10)) {
        const date = new Date(swap.time * 1000).toLocaleString();
        console.log(`[${date}]`);
        console.log(`  ${swap.tokenIn} ${swap.amountIn.toFixed(2)} → ${swap.tokenOut} ${swap.amountOut.toFixed(2)}`);
        if (swap.tonValue > 0) console.log(`  TON value: ${swap.tonValue.toFixed(2)}`);
        console.log();
    }
}

main().catch(console.error);
