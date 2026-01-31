# UEP Bug Bounty Program

## Overview

UEP приглашает исследователей безопасности помочь найти уязвимости в наших смарт-контрактах.

## Scope

### In Scope ✅

| Контракт | Критичность | Описание |
|----------|-------------|----------|
| ShardV8.fc | Critical | Основной токен с banking |
| UepMaster.fc | High | Роутинг к шардам |
| Vault.fc | High | Хранение jettons |
| VaultFactory.fc | Medium | Деплой vault'ов |
| Multisig.fc | High | Мультиподпись admin |

### Out of Scope ❌

- Тестовые контракты (v1-v7)
- Frontend/Backend
- Социальная инженерия
- DoS атаки на инфраструктуру

## Severity Levels

### 🔴 Critical ($5,000 - $50,000)

- Кража средств пользователей
- Бесконечный mint токенов
- Обход multisig
- Полный drain контракта

### 🟠 High ($1,000 - $5,000)

- Манипуляция credit scores
- Обход loan limits
- Несанкционированный доступ к admin функциям
- Блокировка средств пользователей

### 🟡 Medium ($200 - $1,000)

- Обход governance timelock
- Манипуляция голосованием
- Некорректный расчёт процентов
- Утечка приватных данных

### 🟢 Low ($50 - $200)

- Gas optimization issues
- Некритичные логические ошибки
- UI/UX проблемы безопасности

## Rules

### Do ✅

1. Тестируйте только на testnet
2. Сообщайте приватно через security@uep.finance
3. Дайте нам 90 дней на исправление
4. Предоставьте PoC (Proof of Concept)

### Don't ❌

1. Не эксплуатируйте на mainnet
2. Не публикуйте до исправления
3. Не атакуйте других пользователей
4. Не используйте автоматические сканеры

## Report Format

```
Title: [Severity] Brief description

## Summary
One paragraph description

## Vulnerability Details
- Contract: ShardV8.fc
- Function: borrow()
- Line: 175

## Impact
What can attacker achieve?

## Proof of Concept
Step-by-step reproduction:
1. Deploy contract
2. Call function X
3. Observe result Y

## Recommended Fix
Suggested code changes
```

## Known Issues (Won't Fix)

| Issue | Reason |
|-------|--------|
| Admin can pause | By design, emergency feature |
| 7-day timelock | Intentional, protects users |
| Shard restriction | By design, scalability |

## Hall of Fame

| Researcher | Severity | Bounty | Date |
|------------|----------|--------|------|
| - | - | - | - |

*Be the first to find a bug!*

## Contact

- Email: security@uep.finance
- Telegram: @uep_security
- PGP Key: [link]

## Legal

- Участие добровольное
- Выплаты в TON или USDT
- Требуется KYC для выплат > $1000
- Мы не преследуем добросовестных исследователей

---

*Program started: December 2024*
*Last updated: December 23, 2024*
