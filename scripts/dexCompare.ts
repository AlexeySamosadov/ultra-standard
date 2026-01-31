import { Address } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         СРАВНЕНИЕ ЦЕН STON.fi vs DeDust                       ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // STON.fi pools
    const stonfiResp = await fetch("https://api.ston.fi/v1/pools");
    const stonfiPools = await stonfiResp.json();
    
    // DeDust pools  
    const dedustResp = await fetch("https://api.dedust.io/v2/pools");
    const dedustPools = await dedustResp.json();
    
    // Находим общие пары
    const pairs = [
        {name: "TON/USDT", stonfi: null as any, dedust: null as any},
        {name: "TON/NOT", stonfi: null as any, dedust: null as any},
        {name: "TON/DOGS", stonfi: null as any, dedust: null as any},
        {name: "TON/STON", stonfi: null as any, dedust: null as any},
    ];
    
    // STON.fi
    for (const pool of stonfiPools.pool_list || []) {
        const t0 = pool.token0_address === "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c" ? "TON" : pool.token0_symbol;
        const t1 = pool.token1_address === "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c" ? "TON" : pool.token1_symbol;
        
        for (const pair of pairs) {
            const [p0, p1] = pair.name.split("/");
            if ((t0 === p0 && t1 === p1) || (t0 === p1 && t1 === p0)) {
                pair.stonfi = {
                    reserve0: parseFloat(pool.reserve0),
                    reserve1: parseFloat(pool.reserve1),
                    token0: t0,
                    token1: t1,
                    lp_fee: pool.lp_fee
                };
            }
        }
    }
    
    // DeDust
    for (const pool of dedustPools) {
        if (!pool.assets || pool.assets.length !== 2) continue;
        
        let t0 = pool.assets[0].type === 'native' ? 'TON' : pool.assets[0].metadata?.symbol;
        let t1 = pool.assets[1].type === 'native' ? 'TON' : pool.assets[1].metadata?.symbol;
        
        // Нормализуем USDT
        if (t0 === 'USD₮') t0 = 'USDT';
        if (t1 === 'USD₮') t1 = 'USDT';
        
        for (const pair of pairs) {
            const [p0, p1] = pair.name.split("/");
            const p1n = p1 === 'USDT' ? 'USDT' : p1;
            
            if ((t0 === p0 && t1 === p1n) || (t0 === p1n && t1 === p0)) {
                pair.dedust = {
                    reserve0: parseFloat(pool.reserves[0]),
                    reserve1: parseFloat(pool.reserves[1]),
                    token0: t0,
                    token1: t1,
                    tradeFee: pool.tradeFee
                };
            }
        }
    }
    
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (const pair of pairs) {
        console.log(`📊 ${pair.name}`);
        console.log("─".repeat(50));
        
        if (pair.stonfi) {
            const s = pair.stonfi;
            // Определяем какой токен TON
            let price;
            if (s.token0 === 'TON') {
                price = s.reserve1 / s.reserve0;
            } else {
                price = s.reserve0 / s.reserve1;
            }
            // Корректируем decimals
            if (pair.name.includes('USDT')) price = price / 1e3; // 9-6=3
            
            console.log(`  STON.fi:  1 TON = ${price.toFixed(6)} ${pair.name.split('/')[1]}`);
        } else {
            console.log(`  STON.fi:  НЕТ ПУЛА`);
        }
        
        if (pair.dedust) {
            const d = pair.dedust;
            let price;
            if (d.token0 === 'TON') {
                price = d.reserve1 / d.reserve0;
            } else {
                price = d.reserve0 / d.reserve1;
            }
            // Корректируем decimals
            if (pair.name.includes('USDT')) price = price / 1e3;
            
            console.log(`  DeDust:   1 TON = ${price.toFixed(6)} ${pair.name.split('/')[1]}`);
        } else {
            console.log(`  DeDust:   НЕТ ПУЛА`);
        }
        
        // Расчёт спреда
        if (pair.stonfi && pair.dedust) {
            const s = pair.stonfi;
            const d = pair.dedust;
            
            let priceS, priceD;
            if (s.token0 === 'TON') priceS = s.reserve1 / s.reserve0;
            else priceS = s.reserve0 / s.reserve1;
            
            if (d.token0 === 'TON') priceD = d.reserve1 / d.reserve0;
            else priceD = d.reserve0 / d.reserve1;
            
            const spread = Math.abs(priceS - priceD) / Math.min(priceS, priceD) * 100;
            const cheaper = priceS < priceD ? 'STON.fi' : 'DeDust';
            
            console.log(`  📈 Спред: ${spread.toFixed(3)}%`);
            console.log(`  💡 Дешевле на: ${cheaper}`);
        }
        console.log();
    }
    
    // Детальный анализ TON/USDT
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  ДЕТАЛЬНЫЙ АНАЛИЗ TON/USDT");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // Получаем точные данные
    const stonfiTonUsdt = stonfiPools.pool_list?.find((p: any) => 
        p.token0_symbol === 'USD₮' || p.token1_symbol === 'USD₮'
    );
    
    const dedustTonUsdt = dedustPools.find((p: any) =>
        p.assets?.some((a: any) => a.type === 'native') &&
        p.assets?.some((a: any) => a.metadata?.symbol === 'USD₮')
    );
    
    if (stonfiTonUsdt && dedustTonUsdt) {
        // STON.fi
        const sR0 = parseFloat(stonfiTonUsdt.reserve0) / 1e9;
        const sR1 = parseFloat(stonfiTonUsdt.reserve1) / 1e6;
        const sPrice = stonfiTonUsdt.token0_symbol === 'USD₮' ? sR0/sR1 : sR1/sR0;
        
        // DeDust
        const dR0 = parseFloat(dedustTonUsdt.reserves[0]) / 1e9;
        const dR1 = parseFloat(dedustTonUsdt.reserves[1]) / 1e6;
        const dPrice = dedustTonUsdt.assets[0].type === 'native' ? dR1/dR0 : dR0/dR1;
        
        console.log(`STON.fi:`);
        console.log(`  Резервы: ${sR0.toFixed(0)} TON / ${sR1.toFixed(0)} USDT`);
        console.log(`  Цена: 1 TON = ${sPrice.toFixed(4)} USDT`);
        console.log(`  Fee: ${stonfiTonUsdt.lp_fee}%`);
        
        console.log(`\nDeDust:`);
        console.log(`  Резервы: ${dR0.toFixed(0)} TON / ${dR1.toFixed(0)} USDT`);
        console.log(`  Цена: 1 TON = ${dPrice.toFixed(4)} USDT`);
        console.log(`  Fee: ${dedustTonUsdt.tradeFee}%`);
        
        const spread = Math.abs(sPrice - dPrice) / Math.min(sPrice, dPrice) * 100;
        const diff = Math.abs(sPrice - dPrice);
        
        console.log(`\n📊 АРБИТРАЖНАЯ ВОЗМОЖНОСТЬ:`);
        console.log(`  Разница цен: ${diff.toFixed(4)} USDT (${spread.toFixed(3)}%)`);
        
        // Расчёт прибыли
        const amount = 1000; // 1000 TON
        const fees = 0.3 + 0.3; // 0.3% на каждом DEX
        const netSpread = spread - fees;
        const profit = amount * netSpread / 100;
        
        console.log(`\n💰 РАСЧЁТ ДЛЯ 1000 TON:`);
        console.log(`  Спред: ${spread.toFixed(3)}%`);
        console.log(`  Комиссии DEX: ~0.6%`);
        console.log(`  Чистый спред: ${netSpread.toFixed(3)}%`);
        console.log(`  Прибыль: ${profit.toFixed(2)} TON`);
        
        if (netSpread > 0) {
            console.log(`  ✅ АРБИТРАЖ ВЫГОДЕН!`);
        } else {
            console.log(`  ❌ Комиссии съедают прибыль`);
        }
        
        // Стратегия ребалансировки
        console.log(`\n═══════════════════════════════════════════════════════════════`);
        console.log(`  СТРАТЕГИЯ РЕБАЛАНСИРОВКИ РАЗ В СУТКИ`);
        console.log(`═══════════════════════════════════════════════════════════════\n`);
        
        console.log(`Идея: держать ликвидность на обоих DEX и ребалансировать`);
        console.log(`когда спред достигает порога.\n`);
        
        console.log(`Пример с 10,000 TON:`);
        console.log(`  • 5,000 TON на STON.fi`);
        console.log(`  • 5,000 TON на DeDust`);
        console.log();
        console.log(`Если спред > 1%:`);
        console.log(`  • Продать на дорогом DEX`);
        console.log(`  • Купить на дешёвом DEX`);
        console.log(`  • Комиссия: ~0.1 TON за swap`);
        console.log(`  • При спреде 1% и 1000 TON = 10 TON прибыли`);
        console.log(`  • Минус комиссии 0.2 TON = 9.8 TON чистыми`);
    }
}

main().catch(console.error);
