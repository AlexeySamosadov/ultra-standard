import { Address } from "@ton/ton";

async function main() {
    // Анализируем конкретных ботов через events
    const bots = [
        "EQBO7JIbnU1WoNlGdgFtScJrObHXkBp-FT5mAz8UagiG9KQR", // 55 свапов
        "EQD7AY9ov7urTou069yON36pH0Okd-bpd1hxYxA5-Sp54Cza", // 45 свапов
        "EQChVWhcwvtaSX0ukfOSnS8VGu42moMgHImr_faVzdmMoRsa", // 45 свапов
    ];
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              АНАЛИЗ СТРАТЕГИЙ MEV БОТОВ                       ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (const bot of bots) {
        console.log(`\n${"═".repeat(60)}`);
        console.log(`BOT: ${bot}`);
        console.log(`${"═".repeat(60)}\n`);
        
        // Events показывают реальные действия
        const evResp = await fetch(`https://tonapi.io/v2/accounts/${bot}/events?limit=50`);
        const events = await evResp.json();
        
        let swapCount = 0;
        let totalIn = 0;
        let totalOut = 0;
        const tokens = new Set<string>();
        
        for (const event of events.events || []) {
            for (const action of event.actions || []) {
                if (action.type === 'JettonSwap') {
                    swapCount++;
                    const swap = action.JettonSwap;
                    
                    if (swap.jetton_master_in) tokens.add(swap.jetton_master_in.symbol);
                    if (swap.jetton_master_out) tokens.add(swap.jetton_master_out.symbol);
                    
                    // Считаем объём
                    if (swap.ton_in) totalIn += parseInt(swap.ton_in);
                    if (swap.ton_out) totalOut += parseInt(swap.ton_out);
                }
            }
        }
        
        console.log(`Свапов в events: ${swapCount}`);
        console.log(`TON IN: ${(totalIn/1e9).toFixed(2)}`);
        console.log(`TON OUT: ${(totalOut/1e9).toFixed(2)}`);
        console.log(`Токены: ${Array.from(tokens).join(', ')}`);
        
        // Смотрим последние свапы детально
        console.log(`\nПоследние свапы:`);
        let shown = 0;
        for (const event of events.events || []) {
            for (const action of event.actions || []) {
                if (action.type === 'JettonSwap' && shown < 5) {
                    const s = action.JettonSwap;
                    const inAmt = s.amount_in ? parseInt(s.amount_in) / Math.pow(10, s.jetton_master_in?.decimals || 9) : 0;
                    const outAmt = s.amount_out ? parseInt(s.amount_out) / Math.pow(10, s.jetton_master_out?.decimals || 9) : 0;
                    console.log(`  ${s.jetton_master_in?.symbol || 'TON'} ${inAmt.toFixed(2)} → ${s.jetton_master_out?.symbol || 'TON'} ${outAmt.toFixed(2)}`);
                    shown++;
                }
            }
        }
        
        // Проверяем паттерн sandwich
        console.log(`\nАнализ паттерна:`);
        
        // Группируем события по времени
        const byTime: Record<number, any[]> = {};
        for (const event of events.events || []) {
            const time = Math.floor(event.timestamp / 10); // группируем по 10 сек
            if (!byTime[time]) byTime[time] = [];
            byTime[time].push(event);
        }
        
        // Ищем группы с 2+ событиями (потенциальный sandwich)
        let sandwichCount = 0;
        for (const [time, evts] of Object.entries(byTime)) {
            if (evts.length >= 2) sandwichCount++;
        }
        
        if (sandwichCount > 0) {
            console.log(`  ⚠️ Найдено ${sandwichCount} потенциальных sandwich паттернов`);
        }
        
        // Определяем стратегию
        if (swapCount > 20 && tokens.size > 3) {
            console.log(`  🎯 СТРАТЕГИЯ: Multi-token arbitrage`);
        } else if (swapCount > 10) {
            console.log(`  🎯 СТРАТЕГИЯ: Active trading bot`);
        }
    }
    
    // Теперь найдём РЕАЛЬНО прибыльных через историю
    console.log("\n\n╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              ПОИСК ПРИБЫЛЬНЫХ ЧЕРЕЗ ИСТОРИЮ                   ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Ищем кошельки с большим балансом которые взаимодействуют с DEX
    const richWallets = [
        "EQBTrdcnXvdyDyKk37sVEaDFjnveqT131bPlWQgEzeLIQtVS", // 4928 TON
        "EQBCwe_IObXA4Mt3RbcHil2s4-v4YQS3wUDt1-DvZOceeMGO", // 640 TON
    ];
    
    for (const wallet of richWallets) {
        console.log(`\n${wallet}`);
        
        const accResp = await fetch(`https://tonapi.io/v2/accounts/${wallet}`);
        const acc = await accResp.json();
        console.log(`  Баланс: ${((acc.balance || 0)/1e9).toFixed(2)} TON`);
        console.log(`  Тип: ${acc.interfaces?.join(', ') || 'wallet'}`);
        
        const evResp = await fetch(`https://tonapi.io/v2/accounts/${wallet}/events?limit=20`);
        const events = await evResp.json();
        
        let swaps = 0;
        for (const event of events.events || []) {
            for (const action of event.actions || []) {
                if (action.type === 'JettonSwap') swaps++;
            }
        }
        console.log(`  Свапов: ${swaps}`);
        
        if (swaps > 5 && (acc.balance || 0) > 100e9) {
            console.log(`  ✅ ПРИБЫЛЬНЫЙ MEV БОТ!`);
        }
    }
}

main().catch(console.error);
