async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         РЕАЛЬНЫЕ ЦЕНЫ STON.fi vs DeDust                       ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // STON.fi - через assets API
    const stonfiResp = await fetch("https://api.ston.fi/v1/assets");
    const stonfi = await stonfiResp.json();
    
    const tonStonfi = stonfi.asset_list?.find((a: any) => a.symbol === 'TON');
    const usdtStonfi = stonfi.asset_list?.find((a: any) => a.symbol === 'USD₮');
    
    // DeDust - через pools
    const dedustResp = await fetch("https://api.dedust.io/v2/pools");
    const dedust = await dedustResp.json();
    
    // Находим TON/USDT пул на DeDust
    const tonUsdtDedust = dedust.find((p: any) =>
        p.assets?.length === 2 &&
        p.assets.some((a: any) => a.type === 'native') &&
        p.assets.some((a: any) => a.metadata?.symbol === 'USD₮')
    );
    
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  TON/USDT");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // STON.fi цена
    const stonfiPrice = parseFloat(tonStonfi?.dex_usd_price || '0');
    console.log(`STON.fi: 1 TON = $${stonfiPrice.toFixed(4)}`);
    
    // DeDust цена из резервов
    if (tonUsdtDedust) {
        const r0 = parseFloat(tonUsdtDedust.reserves[0]); // TON (9 decimals)
        const r1 = parseFloat(tonUsdtDedust.reserves[1]); // USDT (6 decimals)
        const dedustPrice = (r1 / 1e6) / (r0 / 1e9);
        console.log(`DeDust:  1 TON = $${dedustPrice.toFixed(4)}`);
        
        // Спред
        const spread = Math.abs(stonfiPrice - dedustPrice) / Math.min(stonfiPrice, dedustPrice) * 100;
        const cheaper = stonfiPrice < dedustPrice ? 'STON.fi' : 'DeDust';
        
        console.log(`\n📊 Спред: ${spread.toFixed(4)}%`);
        console.log(`💡 Дешевле купить TON на: ${cheaper}`);
        
        // Ликвидность
        console.log(`\n📈 Ликвидность DeDust:`);
        console.log(`   TON: ${(r0/1e9).toLocaleString()}`);
        console.log(`   USDT: ${(r1/1e6).toLocaleString()}`);
        
        // Расчёт арбитража
        console.log(`\n═══════════════════════════════════════════════════════════════`);
        console.log(`  РАСЧЁТ АРБИТРАЖА`);
        console.log(`═══════════════════════════════════════════════════════════════\n`);
        
        const amount = 1000; // TON
        const diffUsd = Math.abs(stonfiPrice - dedustPrice);
        const grossProfit = amount * diffUsd;
        
        // Комиссии
        const stonfiFeePct = 0.3; // 0.3%
        const dedustFeePct = 0.3; // 0.3%
        const gasFee = 0.15; // ~0.15 TON за swap
        
        const feeUsd = amount * stonfiPrice * (stonfiFeePct + dedustFeePct) / 100 + gasFee * stonfiPrice * 2;
        const netProfit = grossProfit - feeUsd;
        
        console.log(`Сумма: ${amount} TON`);
        console.log(`Разница цен: $${diffUsd.toFixed(4)} за TON`);
        console.log(`Валовая прибыль: $${grossProfit.toFixed(2)}`);
        console.log(`Комиссии DEX (0.6%): $${(amount * stonfiPrice * 0.006).toFixed(2)}`);
        console.log(`Gas (~0.3 TON): $${(0.3 * stonfiPrice).toFixed(2)}`);
        console.log(`Чистая прибыль: $${netProfit.toFixed(2)}`);
        
        if (netProfit > 0) {
            console.log(`\n✅ АРБИТРАЖ ВЫГОДЕН!`);
            console.log(`   ROI: ${(netProfit / (amount * stonfiPrice) * 100).toFixed(3)}%`);
        } else {
            console.log(`\n❌ Арбитраж НЕ выгоден при текущем спреде`);
            
            // Какой спред нужен?
            const minSpread = (stonfiFeePct + dedustFeePct) + (gasFee * 2 / amount * 100);
            console.log(`   Минимальный спред для прибыли: ${minSpread.toFixed(2)}%`);
        }
        
        // Стратегия ребалансировки
        console.log(`\n═══════════════════════════════════════════════════════════════`);
        console.log(`  СТРАТЕГИЯ: РЕБАЛАНСИРОВКА ПРИ БОЛЬШОМ СПРЕДЕ`);
        console.log(`═══════════════════════════════════════════════════════════════\n`);
        
        console.log(`📋 ПЛАН:`);
        console.log(`1. Держим TON на обоих DEX`);
        console.log(`2. Мониторим спред каждый час`);
        console.log(`3. Если спред > 1% - ребалансируем`);
        console.log(`4. Комиссия за ребалансировку: ~0.6% + gas`);
        console.log(`5. Чистая прибыль: спред - 0.7%`);
        console.log();
        console.log(`📊 ПРИМЕР:`);
        console.log(`   Капитал: 10,000 TON ($${(10000 * stonfiPrice).toFixed(0)})`);
        console.log(`   Спред 1.5%: прибыль 0.8% = ${(10000 * 0.008).toFixed(0)} TON`);
        console.log(`   Спред 2%: прибыль 1.3% = ${(10000 * 0.013).toFixed(0)} TON`);
        console.log();
        console.log(`⚠️  ПРОБЛЕМА: спред редко бывает >1%`);
        console.log(`   Текущий спред: ${spread.toFixed(4)}%`);
        console.log(`   Нужно ждать волатильности`);
    }
}

main().catch(console.error);
