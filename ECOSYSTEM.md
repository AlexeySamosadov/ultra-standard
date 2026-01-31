# UEP - Ultra Ecosystem Platform

## 🎯 Обзор

UEP (Ultra Ecosystem Platform) - это полноценная DeFi экосистема на блокчейне TON, включающая:
- Новый токен-стандарт с шардированием
- Банковскую систему с кредитами без залога
- NFT платформу с арендой
- DEX для обмена токенов
- Систему коллекторов для работы с долгами
- On-chain governance

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│                         UEP ECOSYSTEM ARCHITECTURE                          │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                         LAYER 3: APPLICATIONS                        │   │
│  │  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌───────────────────┐ │   │
│  │  │  Wallet   │  │  Lending  │  │    DEX    │  │   NFT Marketplace │ │   │
│  │  │   dApp    │  │   dApp    │  │   dApp    │  │       dApp        │ │   │
│  │  └─────┬─────┘  └─────┬─────┘  └─────┬─────┘  └─────────┬─────────┘ │   │
│  └────────┼──────────────┼──────────────┼──────────────────┼───────────┘   │
│           │              │              │                  │               │
│  ┌────────┼──────────────┼──────────────┼──────────────────┼───────────┐   │
│  │        │         LAYER 2: PROTOCOLS                     │           │   │
│  │        ▼              ▼              ▼                  ▼           │   │
│  │  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌───────────────────┐ │   │
│  │  │  Gasless  │  │  Banking  │  │ UltraSwap │  │  Rental Manager   │ │   │
│  │  │ Transfers │  │  System   │  │           │  │                   │ │   │
│  │  └─────┬─────┘  └─────┬─────┘  └─────┬─────┘  └─────────┬─────────┘ │   │
│  │        │              │              │                  │           │   │
│  │        │        ┌─────┴─────┐        │                  │           │   │
│  │        │        ▼           ▼        │                  │           │   │
│  │        │  ┌──────────┐ ┌─────────┐   │                  │           │   │
│  │        │  │Collectors│ │Governance│  │                  │           │   │
│  │        │  └────┬─────┘ └────┬────┘   │                  │           │   │
│  └────────┼───────┼────────────┼────────┼──────────────────┼───────────┘   │
│           │       │            │        │                  │               │
│  ┌────────┼───────┼────────────┼────────┼──────────────────┼───────────┐   │
│  │        │       │   LAYER 1: CORE CONTRACTS              │           │   │
│  │        ▼       ▼            ▼        ▼                  ▼           │   │
│  │  ┌─────────────────────────────────────────────────────────────┐   │   │
│  │  │                      TOKEN SYSTEM                           │   │   │
│  │  │  ┌─────────────┐    ┌─────────────────────────────────────┐ │   │   │
│  │  │  │ UepMaster   │───▶│           ShardV8 (×16)             │ │   │   │
│  │  │  │             │    │  • Balances    • Credit Scores      │ │   │   │
│  │  │  └─────────────┘    │  • Loans       • Collectors         │ │   │   │
│  │  │                     │  • Governance  • Mentors            │ │   │   │
│  │  │                     └─────────────────────────────────────┘ │   │   │
│  │  └─────────────────────────────────────────────────────────────┘   │   │
│  │                                                                     │   │
│  │  ┌─────────────────────────────────────────────────────────────┐   │   │
│  │  │                       NFT SYSTEM                            │   │   │
│  │  │  ┌─────────────┐    ┌─────────────────────────────────────┐ │   │   │
│  │  │  │ NftMaster   │───▶│           NftShard (×16)            │ │   │   │
│  │  │  │             │    │  • NFT Items   • Ownership          │ │   │   │
│  │  │  └─────────────┘    │  • Metadata    • Rentals            │ │   │   │
│  │  │                     └─────────────────────────────────────┘ │   │   │
│  │  └─────────────────────────────────────────────────────────────┘   │   │
│  │                                                                     │   │
│  │  ┌─────────────────────────────────────────────────────────────┐   │   │
│  │  │                     WRAPPER SYSTEM                          │   │   │
│  │  │  ┌─────────────┐    ┌─────────────┐    ┌─────────────────┐  │   │   │
│  │  │  │VaultFactory │───▶│   Vault     │◀──▶│  Jetton (USDT)  │  │   │   │
│  │  │  │             │    │ (holds XXX) │    │                 │  │   │   │
│  │  │  └─────────────┘    └──────┬──────┘    └─────────────────┘  │   │   │
│  │  │                            │                                │   │   │
│  │  │                            ▼                                │   │   │
│  │  │                     ┌─────────────┐                         │   │   │
│  │  │                     │  uXXX Token │  (wrapped with scores)  │   │   │
│  │  │                     └─────────────┘                         │   │   │
│  │  └─────────────────────────────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│                              TON BLOCKCHAIN                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## ✅ Реализованные компоненты

### 1. Token Standard (UEP-1)

| Контракт | Версия | Статус | Описание |
|----------|--------|--------|----------|
| `TokenMaster.fc` | v1 | ✅ Done | Базовый мастер-контракт |
| `TokenMasterV3.fc` | v3 | ✅ Done | С gasless переводами |
| `UepMaster.fc` | v1 | ✅ Done | Роутинг к ShardV8 |
| `Shard.fc` | v1-v8 | ✅ Done | Эволюция от простого до полного banking |
| `ShardV8.fc` | v8 | ✅ Done | **Финальная версия** с полным функционалом |

**Особенности ShardV8:**
```
┌────────────────────────────────────────────────────────────────┐
│                    ShardV8 User Data                           │
├────────────────────────────────────────────────────────────────┤
│  balance      │ 120 bits │ Баланс токенов                     │
│  borrow_score │  16 bits │ Кредитный рейтинг (для займов)     │
│  collect_score│  16 bits │ Рейтинг коллектора                 │
│  total_repaid │  64 bits │ Всего погашено (история)           │
│  loan         │  64 bits │ Текущий займ                       │
│  due          │  32 bits │ Срок погашения                     │
│  collector    │ address  │ Коллектор (если долг продан)       │
│  mentor       │ address  │ Ментор (для новичков)              │
│  mentee_count │   8 bits │ Количество менти                   │
└────────────────────────────────────────────────────────────────┘
```

### 2. Banking System

| Функция | Op Code | Статус | Описание |
|---------|---------|--------|----------|
| `borrow` | 0x82 | ✅ Tested | Взять кредит (лимит = min(score×5, repaid×0.8)) |
| `repay` | 0x83 | ✅ Tested | Погасить кредит (+bscore) |
| `buy_debt` | 0x90 | ✅ Tested | Купить просроченный долг (аукцион) |
| `sell_debt` | 0x91 | ✅ Done | Продать долг другому коллектору |
| `settlement` | 0x92 | ✅ Tested | Погашение долга коллектору |

**Формула кредитного лимита:**
```
limit = min(borrow_score × multiplier, total_repaid × 80%)
```

**Dutch Auction для долгов:**
```
┌─────────────────────────────────────────────────────────────┐
│  Цена долга падает со временем:                             │
│                                                             │
│  100% ┤                                                     │
│       │                                                     │
│   50% ┤ ████████                                            │
│       │         ████████                                    │
│   10% ┤                 ████████████████████████            │
│       └─────────────────────────────────────────────────    │
│         0 дней        15 дней        30 дней                │
│                                                             │
│  Старт: 50% от суммы долга                                  │
│  Минимум: 10% от суммы долга                                │
└─────────────────────────────────────────────────────────────┘
```

### 3. Collector System

| Функция | Статус | Описание |
|---------|--------|----------|
| Collector Tiers | ✅ Done | cscore 0-50 (нельзя), 50-200 (дорогие), 200+ (все) |
| Mentor System | ✅ Done | Опытные коллекторы обучают новичков |
| Score Penalties | ✅ Done | Плохой settlement = -30 cscore |
| Score Bonuses | ✅ Done | Хороший settlement = +5 cscore |

### 4. Governance System

| Функция | Op Code | Статус | Описание |
|---------|---------|--------|----------|
| `propose` | 0xD1 | ✅ Tested | Предложить изменение (admin, ±20%) |
| `vote` | 0xD2 | ✅ Tested | Голосовать (вес = баланс) |
| `execute` | 0xD3 | ✅ Tested | Применить после timelock |
| `cancel` | 0xD4 | ✅ Done | Отменить предложение |
| `emergency_pause` | 0xDF | ✅ Done | Экстренная пауза |
| `emergency_unpause` | 0xDE | ✅ Done | Снять паузу |

**Настраиваемые параметры (9 шт):**
1. `score_per_repay` - делитель для начисления bscore
2. `score_per_buyout` - делитель для buyout score
3. `loan_score_mult` - множитель score для лимита
4. `loan_repaid_pct` - процент от repaid для лимита
5. `settlement_min_pct` - минимальный % settlement
6. `settlement_pool_pct` - доля пула от settlement
7. `auction_start_pct` - стартовая цена аукциона
8. `auction_min_pct` - минимальная цена аукциона
9. `min_collect_score` - минимальный cscore для покупки долгов

### 5. Wrapper System (для существующих Jettons)

| Контракт | Статус | Описание |
|----------|--------|----------|
| `VaultFactory.fc` | ✅ Done | Деплоит пары Vault + UepMaster |
| `Vault.fc` | ✅ Done | Хранит оригинальные jettons |
| `withdraw_to_vault` | ✅ Tested | Unwrap uXXX → XXX |

```
┌─────────────────────────────────────────────────────────────┐
│                    WRAPPING FLOW                            │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   USDT (Jetton)  ──deposit──▶  Vault  ──mint──▶  uUSDT     │
│                                  │                          │
│   uUSDT          ──withdraw──▶  Vault  ──send──▶  USDT     │
│                                                             │
│   uUSDT имеет все фичи UEP:                                │
│   • Credit scores                                           │
│   • Займы без залога                                        │
│   • Gasless переводы                                        │
│   • Governance                                              │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 6. NFT System

| Контракт | Статус | Описание |
|----------|--------|----------|
| `NftMaster.fc` | ✅ Done | Мастер NFT коллекции |
| `NftShard.fc` | ✅ Done | Шардированное хранение NFT |
| `UepNftCollection.fc` | ✅ Done | TEP-62 совместимая коллекция |
| `UepNftItem.fc` | ✅ Done | TEP-62 совместимый NFT item |

### 7. Rental System

| Контракт | Статус | Описание |
|----------|--------|----------|
| `RentalManager.fc` | ✅ Done | Базовый менеджер аренды |
| `RentalManagerV2.fc` | ✅ Done | С улучшенной логикой |

### 8. DEX

| Контракт | Статус | Описание |
|----------|--------|----------|
| `UltraSwap.fc` | ✅ Done | AMM для обмена UEP токенов |

### 9. Infrastructure

| Контракт | Статус | Описание |
|----------|--------|----------|
| `GasStation.fc` | ✅ Done | Gasless транзакции v1 |
| `GasStationV2.fc` | ✅ Done | Улучшенная версия |
| `GasStationV3.fc` | ✅ Done | С поддержкой swap |
| `CreditPool.fc` | ✅ Done | Пул ликвидности для займов |
| `CreditRegistry.fc` | ✅ Done | Реестр кредитных историй |
| `InsurancePool.fc` | ✅ Done | Страховой пул |
| `Multisig.fc` | ✅ Done | N-of-M мультиподпись для admin |
| `EventLogger.fc` | ✅ Done | Логирование событий для мониторинга |

---

## 🚀 Mainnet Deployments

### Последние тестовые деплои:

| Контракт | Адрес | Статус |
|----------|-------|--------|
| VaultFactory | `EQAnxOJ7r9RufhfjWY8qRWETFYjcPWKSjxYrlPoyodQ1DcK9` | ✅ Active |
| uULT Shard 4 | `EQBQvn1saaMuGx0MPrMwvTiggXYSSbmtzHTFaxm1rBRlPzoz` | ✅ Active |
| ShardV8 (60s timelock) | `EQBmud5ECmdzJgJqqt6jUNxTplCn_LUwkIfgv8n6DRkqjkjB` | ✅ Active |

---

## 📋 TODO: Что ещё нужно реализовать

### Высокий приоритет

| Задача | Сложность | Описание |
|--------|-----------|----------|
| 🔴 Frontend dApp | High | Web-интерфейс для всех функций |
| 🔴 Telegram Mini App | High | Интеграция с Telegram |
| 🔴 SDK/API | Medium | JavaScript SDK для разработчиков |
| 🔴 Аудит безопасности | High | Профессиональный аудит контрактов |

### Средний приоритет

| Задача | Сложность | Описание |
|--------|-----------|----------|
| 🟡 Liquidation Bot | Medium | Автоматическая ликвидация просроченных долгов |
| 🟡 Oracle Integration | Medium | Ценовые оракулы для collateral |
| 🟡 Multi-token Collateral | Medium | Залог в разных токенах |
| 🟡 Flash Loans | Medium | Мгновенные займы в одной транзакции |
| 🟡 Staking | Low | Стейкинг токенов для дохода |

### Низкий приоритет

| Задача | Сложность | Описание |
|--------|-----------|----------|
| 🟢 Analytics Dashboard | Low | Статистика и графики |
| 🟢 Notification System | Low | Уведомления о событиях |
| 🟢 Mobile App | High | Нативное мобильное приложение |
| 🟢 Cross-chain Bridge | High | Мост в другие блокчейны |

---

## 🏗️ Архитектура системы

### Шардирование

```
┌─────────────────────────────────────────────────────────────────┐
│                     SHARDING ARCHITECTURE                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  User Address Hash → Shard ID (0-15)                           │
│                                                                 │
│  ┌─────────┐                                                   │
│  │ Master  │                                                   │
│  └────┬────┘                                                   │
│       │                                                        │
│       ├──────┬──────┬──────┬──────┬──────┬─────── ... ──┐     │
│       ▼      ▼      ▼      ▼      ▼      ▼              ▼     │
│  ┌───────┐┌───────┐┌───────┐┌───────┐┌───────┐    ┌───────┐   │
│  │Shard 0││Shard 1││Shard 2││Shard 3││Shard 4│....│Shard15│   │
│  └───────┘└───────┘└───────┘└───────┘└───────┘    └───────┘   │
│                                                                 │
│  Преимущества:                                                 │
│  • Параллельная обработка транзакций                           │
│  • Снижение нагрузки на отдельные контракты                    │
│  • Масштабируемость до миллионов пользователей                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Credit Score System

```
┌─────────────────────────────────────────────────────────────────┐
│                    CREDIT SCORE FLOW                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐                                               │
│  │  New User   │  bscore = 0, cscore = 0                       │
│  └──────┬──────┘                                               │
│         │                                                       │
│         ▼  Repay loans                                         │
│  ┌─────────────┐                                               │
│  │ bscore += N │  N = repaid_amount / score_per_repay          │
│  └──────┬──────┘                                               │
│         │                                                       │
│         ▼  Buy & settle debts                                  │
│  ┌─────────────┐                                               │
│  │ cscore += M │  M depends on settlement quality              │
│  └──────┬──────┘                                               │
│         │                                                       │
│         ▼                                                       │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    BENEFITS                              │   │
│  │  • Higher bscore → Higher loan limits                   │   │
│  │  • Higher cscore → Access to cheaper debts              │   │
│  │  • Score is portable (on-chain reputation)              │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 💰 Экономическая модель

### Revenue Streams

| Источник | Получатель | Описание |
|----------|------------|----------|
| Loan Interest | Pool + Protocol | Проценты по займам |
| Settlement Fee | Pool (30%) | Комиссия при погашении долга |
| Swap Fee | LP + Protocol | Комиссия DEX |
| Rental Fee | Owner + Protocol | Комиссия за аренду NFT |
| Gas Fee | Gas Station | Комиссия за gasless транзакции |

### Token Utility

```
┌─────────────────────────────────────────────────────────────────┐
│                      ULT TOKEN UTILITY                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  💳 PAYMENTS                                                   │
│  • Оплата комиссий                                             │
│  • Gasless транзакции                                          │
│                                                                 │
│  🏦 DEFI                                                       │
│  • Залог для займов                                            │
│  • Ликвидность в пулах                                         │
│  • Стейкинг для дохода                                         │
│                                                                 │
│  🗳️ GOVERNANCE                                                 │
│  • Голосование за изменения                                    │
│  • Вес голоса = баланс токенов                                 │
│                                                                 │
│  📈 SPECULATION                                                │
│  • Торговля на DEX                                             │
│  • Арбитраж между пулами                                       │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🔐 Безопасность

### Реализованные механизмы

| Механизм | Описание |
|----------|----------|
| Timelock | 7 дней на изменения governance (60 сек в тесте) |
| ±20% Limit | Изменения параметров ограничены ±20% |
| Emergency Pause | Админ может остановить систему |
| Score Penalties | Наказание за плохое поведение |
| Dual Score | Разделение borrow и collect scores |

### Рекомендации перед продакшеном

1. ✅ Провести аудит всех контрактов
2. ✅ Увеличить timelock до 7 дней
3. ✅ Настроить мультисиг для admin
4. ✅ Добавить rate limiting
5. ✅ Реализовать circuit breakers

---

## 📊 Метрики успеха

| Метрика | Цель (6 мес) | Цель (1 год) |
|---------|--------------|--------------|
| TVL | $1M | $10M |
| Active Users | 10,000 | 100,000 |
| Daily Transactions | 50,000 | 500,000 |
| Loans Issued | $500K | $5M |
| NFTs Minted | 50,000 | 500,000 |

---

## 🗓️ Roadmap

### Q1 2025 - Foundation
- [x] Core contracts development
- [x] Banking system (borrow/repay/scores)
- [x] Collector system (buy_debt/settlement)
- [x] Governance (propose/vote/execute)
- [x] Multisig admin
- [x] Event monitoring
- [x] Security audit (internal)
- [x] Mainnet testing
- [ ] Professional security audit
- [ ] Frontend MVP (web wallet)
- [ ] Add 2-of-3 multisig owners

### Q2 2025 - Growth
- [ ] Telegram Mini App
- [ ] SDK/API for developers
- [ ] Liquidation bot (автоматическая покупка просроченных долгов)
- [ ] Marketing launch
- [ ] First partnerships (DEX, wallets)
- [ ] Staking rewards

### Q3 2025 - Expansion
- [ ] Mobile app (iOS/Android)
- [ ] Flash loans
- [ ] Multi-collateral (залог в разных токенах)
- [ ] Price oracles integration
- [ ] Insurance fund activation

### Q4 2025 - Maturity
- [ ] Cross-chain bridge (ETH, BSC)
- [ ] Institutional features
- [ ] DAO transition (полная децентрализация)
- [ ] Advanced analytics dashboard

---

## 📁 Структура проекта

```
ultra-standard/
├── contracts/
│   ├── ShardV8.fc          # Main token shard (banking + governance)
│   ├── UepMaster.fc        # Token master with routing
│   ├── Vault.fc            # Jetton wrapper vault
│   ├── VaultFactory.fc     # Deploys Vault + Master pairs
│   ├── NftMaster.fc        # NFT collection master
│   ├── NftShard.fc         # NFT storage shard
│   ├── RentalManagerV2.fc  # NFT rental system
│   ├── UltraSwap.fc        # DEX AMM
│   ├── GasStationV3.fc     # Gasless transactions
│   ├── CreditPool.fc       # Lending pool
│   └── InsurancePool.fc    # Insurance fund
├── scripts/
│   ├── deployVaultFactory.ts
│   ├── createWrapped.ts
│   ├── testUultFull.ts     # Full test suite
│   └── ...
├── wrappers/
│   └── *.compile.ts
└── build/
    └── *.compiled.json
```

---

## 🤝 Контакты

- **GitHub**: [ultra-standard](https://github.com/user/ultra-standard)
- **Telegram**: @uep_official
- **Website**: https://uep.finance

---

*Документ обновлён: 23 декабря 2024*
