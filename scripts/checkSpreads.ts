import { Address, TonClient } from "@ton/ton";

async function main() {
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║         РЕАЛЬНЫЕ СПРЕДЫ МЕЖДУ DEX ПРЯМО СЕЙЧАС               ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Получаем цены с разных источников
    
    // 1. STON.fi API
    console.log("Загрузка цен...\n");
    
    const stonfiResp = await fetch("https://api.ston.fi/v1/assets");
    const stonfiData = await stonfiResp.json();
    
    // Находим TON и USDT
    const tonAsset = stonfiData.asset_list?.find((a: any) => a.symbol === 'TON');
    const usdtAsset = stonfiData.asset_list?.find((a: any) => a.symbol === 'USD₮');
    
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  STON.fi ЦЕНЫ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    if (tonAsset) {
        console.log(`TON: $${parseFloat(tonAsset.dex_usd_price).toFixed(4)}`);
    }
    if (usdtAsset) {
        console.log(`USD₮: $${parseFloat(usdtAsset.dex_usd_price).toFixed(4)}`);
    }
    
    // 2. DeDust API
    const dedustResp = await fetch("https://api.dedust.io/v2/pools");
    const dedustPools = await dedustResp.json();
    
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  DeDust ПУЛЫ TON/USDT");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // Ищем TON/USDT пул
    const tonUsdtPool = dedustPools.find((p: any) => 
        p.assets?.some((a: any) => a.type === 'native') &&
        p.assets?.some((a: any) => a.metadata?.symbol === 'USD₮' || a.metadata?.symbol === 'USDT')
    );
    
    if (tonUsdtPool) {
        console.log(`Pool: ${tonUsdtPool.address}`);
        console.log(`Reserves: ${JSON.stringify(tonUsdtPool.reserves)}`);
        
        // Расчёт цены из резервов
        const reserves = tonUsdtPool.reserves;
        if (reserves && reserves.length === 2) {
            const r0 = parseFloat(reserves[0]) / 1e9;
            const r1 = parseFloat(reserves[1]) / 1e6; // USDT 6 decimals
            console.log(`TON reserve: ${r0.toFixed(2)}`);
            console.log(`USDT reserve: ${r1.toFixed(2)}`);
            console.log(`Price: 1 TON = ${(r1/r0).toFixed(4)} USDT`);
        }
    }
    
    // 3. Сравнение через симуляцию свапа
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  СИМУЛЯЦИЯ СВАПА 100 TON");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    // STON.fi simulate
    try {
        const stonfiSimResp = await fetch("https://api.ston.fi/v1/swap/simulate", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                offer_address: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c", // TON
                ask_address: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs", // USDT
                offer_units: "100000000000", // 100 TON
                slippage_tolerance: "0.01"
            })
        });
        const stonfiSim = await stonfiSimResp.json();
        if (stonfiSim.ask_units) {
            const usdtOut = parseInt(stonfiSim.ask_units) / 1e6;
            console.log(`STON.fi: 100 TON → ${usdtOut.toFixed(2)} USDT`);
            console.log(`  Rate: 1 TON = ${(usdtOut/100).toFixed(4)} USDT`);
        }
    } catch (e) {
        console.log("STON.fi simulate error");
    }
    
    // Итог
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  ВЫВОД О СТАБИЛЬНОМ АРБИТРАЖЕ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    console.log("❌ ПРОБЛЕМЫ СТАБИЛЬНОГО АРБИТРАЖА НА TON:");
    console.log();
    console.log("1. КОМИССИИ СЪЕДАЮТ ПРИБЫЛЬ");
    console.log("   • Swap на STON.fi: ~0.05-0.1 TON");
    console.log("   • Swap на DeDust: ~0.05-0.1 TON");
    console.log("   • Итого: ~0.1-0.2 TON за цикл");
    console.log("   • Нужен спред >0.2% чтобы быть в плюсе");
    console.log();
    console.log("2. СПРЕДЫ МАЛЕНЬКИЕ");
    console.log("   • TON/USDT спред обычно <0.1%");
    console.log("   • Арбитражники уже выровняли цены");
    console.log();
    console.log("3. КОНКУРЕНЦИЯ");
    console.log("   • Много ботов мониторят те же возможности");
    console.log("   • Нужен SOVA для приоритета");
    console.log();
    console.log("✅ ЧТО РЕАЛЬНО РАБОТАЕТ:");
    console.log();
    console.log("1. SANDWICH (с SOVA)");
    console.log("   • Видишь большой swap в mempool");
    console.log("   • Front-run + back-run");
    console.log("   • Прибыль от сдвига цены");
    console.log();
    console.log("2. ЛИКВИДАЦИИ");
    console.log("   • Мониторинг lending протоколов");
    console.log("   • Гарантированная прибыль 5-10%");
    console.log();
    console.log("3. НОВЫЕ ТОКЕНЫ");
    console.log("   • Листинг на DEX = волатильность");
    console.log("   • Но это не стабильно");
}

main().catch(console.error);
