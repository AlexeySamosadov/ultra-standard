import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano, beginCell, Address } from '@ton/core';
import { CreditPoolV2 } from '../wrappers/CreditPoolV2';
import { CreditRegistry } from '../wrappers/CreditRegistry';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('CreditPoolV2', () => {
    let poolCode: Cell;
    let registryCode: Cell;

    beforeAll(async () => {
        poolCode = await compile('CreditPoolV2');
        registryCode = await compile('CreditRegistry');
    });

    let blockchain: Blockchain;
    let deployer: SandboxContract<TreasuryContract>;
    let admin: SandboxContract<TreasuryContract>;
    let token: SandboxContract<TreasuryContract>; // Mock uBTC token
    let oracle: SandboxContract<TreasuryContract>; // Mock oracle
    let lender: SandboxContract<TreasuryContract>;
    let borrower: SandboxContract<TreasuryContract>;
    let liquidator: SandboxContract<TreasuryContract>;
    let pool: SandboxContract<CreditPoolV2>;
    let registry: SandboxContract<CreditRegistry>;

    // BTC price: $60,000 = 6000000 cents
    const BTC_PRICE = 6000000n;
    // Satoshi amounts
    const ONE_BTC = 100000000n;
    const DEPOSIT_AMOUNT = ONE_BTC * 10n; // 10 BTC liquidity

    beforeEach(async () => {
        blockchain = await Blockchain.create();

        deployer = await blockchain.treasury('deployer');
        admin = await blockchain.treasury('admin');
        token = await blockchain.treasury('token');
        oracle = await blockchain.treasury('oracle');
        lender = await blockchain.treasury('lender');
        borrower = await blockchain.treasury('borrower');
        liquidator = await blockchain.treasury('liquidator');

        // Deploy CreditRegistry
        registry = blockchain.openContract(
            CreditRegistry.createFromConfig({ admin: admin.address }, registryCode)
        );
        await registry.sendDeploy(deployer.getSender(), toNano('0.1'));

        // Deploy CreditPoolV2
        pool = blockchain.openContract(
            CreditPoolV2.createFromConfig(
                {
                    admin: admin.address,
                    token: token.address,
                    registry: registry.address,
                    oracle: oracle.address,
                },
                poolCode
            )
        );

        const deployResult = await pool.sendDeploy(deployer.getSender(), toNano('0.1'));
        expect(deployResult.transactions).toHaveTransaction({
            from: deployer.address,
            to: pool.address,
            deploy: true,
            success: true,
        });
    });

    describe('Deployment', () => {
        it('should deploy with correct initial config', async () => {
            const stats = await pool.getPoolStats();
            expect(stats.deposits).toBe(0n);
            expect(stats.borrowed).toBe(0n);
            expect(stats.insurance).toBe(0n);

            const oracleAddr = await pool.getOracle();
            expect(oracleAddr.equals(oracle.address)).toBe(true);

            const ratio = await pool.getLiquidationRatio();
            expect(ratio).toBe(120); // 120%
        });

        it('should start with invalid oracle (no price set)', async () => {
            const isValid = await pool.isOracleValid();
            expect(isValid).toBe(false);

            const priceData = await pool.getBtcPrice();
            expect(priceData.price).toBe(0n);
        });
    });

    describe('Oracle Integration', () => {
        it('should accept price update from oracle', async () => {
            const result = await pool.sendUpdatePrice(
                oracle.getSender(),
                BTC_PRICE,
                toNano('0.05')
            );

            expect(result.transactions).toHaveTransaction({
                from: oracle.address,
                to: pool.address,
                success: true,
            });

            const priceData = await pool.getBtcPrice();
            expect(priceData.price).toBe(BTC_PRICE);
            expect(priceData.timestamp).toBeGreaterThan(0);

            const isValid = await pool.isOracleValid();
            expect(isValid).toBe(true);
        });

        it('should reject price update from non-oracle', async () => {
            const result = await pool.sendUpdatePrice(
                admin.getSender(),
                BTC_PRICE,
                toNano('0.05')
            );

            expect(result.transactions).toHaveTransaction({
                from: admin.address,
                to: pool.address,
                success: false,
                exitCode: 501,
            });
        });

        it('should reject zero price', async () => {
            const result = await pool.sendUpdatePrice(
                oracle.getSender(),
                0n,
                toNano('0.05')
            );

            expect(result.transactions).toHaveTransaction({
                from: oracle.address,
                to: pool.address,
                success: false,
                exitCode: 502,
            });
        });

        it('should allow admin to set new oracle', async () => {
            const newOracle = await blockchain.treasury('newOracle');

            const result = await pool.sendSetOracle(
                admin.getSender(),
                newOracle.address,
                toNano('0.05')
            );

            expect(result.transactions).toHaveTransaction({
                from: admin.address,
                to: pool.address,
                success: true,
            });

            const oracleAddr = await pool.getOracle();
            expect(oracleAddr.equals(newOracle.address)).toBe(true);
        });

        it('should reject set oracle from non-admin', async () => {
            const newOracle = await blockchain.treasury('newOracle');

            const result = await pool.sendSetOracle(
                borrower.getSender(),
                newOracle.address,
                toNano('0.05')
            );

            expect(result.transactions).toHaveTransaction({
                from: borrower.address,
                to: pool.address,
                success: false,
                exitCode: 500,
            });
        });
    });

    describe('Deposit/Withdraw', () => {
        it('should accept deposit', async () => {
            const result = await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);

            expect(result.transactions).toHaveTransaction({
                from: lender.address,
                to: pool.address,
                success: true,
            });

            const stats = await pool.getPoolStats();
            expect(stats.deposits).toBe(DEPOSIT_AMOUNT);
        });

        it('should process withdrawal', async () => {
            // First deposit
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);

            // Then withdraw half
            const withdrawAmount = DEPOSIT_AMOUNT / 2n;
            const result = await pool.sendWithdraw(lender.getSender(), withdrawAmount);

            expect(result.transactions).toHaveTransaction({
                from: lender.address,
                to: pool.address,
                success: true,
            });

            // Should send tokens to lender
            expect(result.transactions).toHaveTransaction({
                from: pool.address,
                to: token.address,
                success: true,
            });

            const stats = await pool.getPoolStats();
            expect(stats.deposits).toBe(DEPOSIT_AMOUNT - withdrawAmount);
        });

        it('should reject withdrawal exceeding available liquidity', async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);

            // Try to withdraw more than deposited
            const result = await pool.sendWithdraw(lender.getSender(), DEPOSIT_AMOUNT + ONE_BTC);

            expect(result.transactions).toHaveTransaction({
                from: lender.address,
                to: pool.address,
                success: false,
                exitCode: 430,
            });
        });
    });

    describe('Borrow with USD Limit Calculation', () => {
        beforeEach(async () => {
            // Setup: deposit liquidity and set oracle price
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));
        });

        it('should calculate correct max loan USD for score', async () => {
            // Score 500 * multiplier 20 = 10000 cents = $100
            const maxUsd = await pool.getMaxLoanUsd(500);
            expect(maxUsd).toBe(10000n); // $100 in cents

            // Score 700 * 20 = 14000 cents = $140
            const maxUsd700 = await pool.getMaxLoanUsd(700);
            expect(maxUsd700).toBe(14000n);

            // Score 300 = minimum
            const maxUsd300 = await pool.getMaxLoanUsd(300);
            expect(maxUsd300).toBe(6000n); // $60

            // Score < 300 = 0
            const maxUsd200 = await pool.getMaxLoanUsd(200);
            expect(maxUsd200).toBe(0n);
        });

        it('should calculate max loan BTC at current price', async () => {
            // Score 500 -> $100 max -> at $60k BTC = ~166,666 satoshi
            const maxBtc = await pool.getMaxLoanBtc(500);
            // 10000 cents * 100000000 / 6000000 cents = 166666 satoshi
            expect(maxBtc).toBe(166666n);
        });

        it('should accept borrow from registry', async () => {
            // Score 500, max $100, at $60k = ~166666 sat
            const borrowAmount = 150000n; // Under limit

            const result = await pool.sendBorrow(
                borrower.getSender(), // Must come from registry
                borrowAmount,
                0n, // No collateral
                toNano('0.2')
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: true,
            });

            // Should send tokens to borrower
            expect(result.transactions).toHaveTransaction({
                from: pool.address,
                to: token.address,
                success: true,
            });

            const loan = await pool.getLoan(borrower.address); // Borrower address stored
            expect(loan.amountSat).toBeGreaterThan(0n);
        });

        it('should reject borrow not from registry', async () => {
            const result = await pool.sendBorrow(
                borrower.getSender(), // Direct call, not from registry
                100000n,
                0n,
                toNano('0.2')
            );

            expect(result.transactions).toHaveTransaction({
                from: borrower.address,
                to: pool.address,
                success: false,
                exitCode: 400, // Not from registry
            });
        });

        it('should reject borrow when over USD limit', async () => {
            // Score 500 max is $100 (10000 cents) -> ~166666 sat
            // Try to borrow 200000 sat = $120 -> over limit
            const borrowAmount = 200000n;

            const result = await pool.sendBorrow(
                borrower.getSender(),
                borrowAmount,
                0n,
                toNano('0.2')
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: false,
                exitCode: 402, // Over USD limit
            });
        });

        it('should reject borrow when oracle stale', async () => {
            // Advance time past staleness threshold (1 hour)
            blockchain.now = Math.floor(Date.now() / 1000) + 3700;

            const isValid = await pool.isOracleValid();
            expect(isValid).toBe(false);

            const result = await pool.sendBorrow(
                borrower.getSender(),
                100000n,
                0n,
                toNano('0.2')
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: false,
                exitCode: 503, // Oracle stale
            });
        });

        it('should reject borrow exceeding available liquidity', async () => {
            // Try to borrow more than pool has
            // But also need to be under USD limit with score
            // Let's use higher score to allow larger loan
            const borrowAmount = DEPOSIT_AMOUNT + ONE_BTC;

            const result = await pool.sendBorrow(
                borrower.getSender(),
                borrowAmount,
                0n,
                toNano('0.2')
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: false,
                // Could be 402 (USD limit) or 403 (liquidity) depending on score
            });
        });
    });

    describe('Repay', () => {
        beforeEach(async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));

            // Create a loan
            await pool.sendBorrow(borrower.getSender(), 150000n, 0n, toNano('0.2'));
        });

        it('should process full repayment', async () => {
            // Registry is the borrower in our test setup
            const loan = await pool.getLoan(borrower.address);
            const loanAmount = loan.amountSat;

            const result = await pool.sendRepay(
                borrower.getSender(), // Borrower repays
                loanAmount
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: true,
            });

            // Loan should be cleared
            const loanAfter = await pool.getLoan(borrower.address);
            expect(loanAfter.amountSat).toBe(0n);
        });

        it('should process partial repayment', async () => {
            const loan = await pool.getLoan(borrower.address);
            const partialAmount = loan.amountSat / 2n;

            const result = await pool.sendRepay(borrower.getSender(), partialAmount);

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: true,
            });

            const loanAfter = await pool.getLoan(borrower.address);
            expect(loanAfter.amountSat).toBe(loan.amountSat - partialAmount);
            // USD debt should also be reduced proportionally
            expect(loanAfter.debtUsd).toBeLessThan(loan.debtUsd);
        });

        it('should reject repay with no loan', async () => {
            const result = await pool.sendRepay(
                borrower.getSender(), // No loan for this address
                100000n
            );

            expect(result.transactions).toHaveTransaction({
                from: borrower.address,
                to: pool.address,
                success: false,
                exitCode: 410,
            });
        });
    });

    describe('Add Collateral', () => {
        beforeEach(async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));
            await pool.sendBorrow(borrower.getSender(), 150000n, 0n, toNano('0.2'));
        });

        it('should add collateral to existing loan', async () => {
            const collateralAmount = 100000n;

            const result = await pool.sendAddCollateral(
                borrower.getSender(),
                collateralAmount
            );

            expect(result.transactions).toHaveTransaction({
                from: registry.address,
                to: pool.address,
                success: true,
            });

            const loan = await pool.getLoan(borrower.address);
            expect(loan.collateralSat).toBe(collateralAmount);
        });

        it('should reject add collateral with no loan', async () => {
            const result = await pool.sendAddCollateral(
                borrower.getSender(), // No loan
                100000n
            );

            expect(result.transactions).toHaveTransaction({
                from: borrower.address,
                to: pool.address,
                success: false,
                exitCode: 440,
            });
        });
    });

    describe('Liquidation', () => {
        beforeEach(async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));
            // Create loan with some collateral
            await pool.sendBorrow(borrower.getSender(), 150000n, 50000n, toNano('0.2'));
        });

        it('should reject liquidation when loan is healthy', async () => {
            // Loan with good collateral ratio
            const isLiquidatable = await pool.isLiquidatable(registry.address);
            expect(isLiquidatable).toBe(0); // Not liquidatable

            const result = await pool.sendLiquidate(
                liquidator.getSender(),
                registry.address
            );

            expect(result.transactions).toHaveTransaction({
                from: liquidator.address,
                to: pool.address,
                success: false,
                exitCode: 421, // Not liquidatable
            });
        });

        it('should allow liquidation when undercollateralized', async () => {
            // Drop BTC price significantly to make loan undercollateralized
            const lowPrice = 1000000n; // $10,000 (vs $60,000)
            await pool.sendUpdatePrice(oracle.getSender(), lowPrice, toNano('0.05'));

            // Check if liquidatable now
            const isLiquidatable = await pool.isLiquidatable(registry.address);
            expect(isLiquidatable).toBeGreaterThan(0);

            const result = await pool.sendLiquidate(
                liquidator.getSender(),
                registry.address
            );

            expect(result.transactions).toHaveTransaction({
                from: liquidator.address,
                to: pool.address,
                success: true,
            });

            // Loan should be cleared
            const loan = await pool.getLoan(borrower.address);
            expect(loan.amountSat).toBe(0n);

            // Liquidator should receive reward (5% of collateral)
            expect(result.transactions).toHaveTransaction({
                from: pool.address,
                to: token.address,
                success: true,
            });
        });

        it('should allow liquidation when overdue', async () => {
            // Advance time past due date (30 days)
            blockchain.now = Math.floor(Date.now() / 1000) + 31 * 24 * 3600;

            // Update price to keep it fresh
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));

            const isLiquidatable = await pool.isLiquidatable(registry.address);
            expect(isLiquidatable).toBe(2); // Overdue

            const result = await pool.sendLiquidate(
                liquidator.getSender(),
                registry.address
            );

            expect(result.transactions).toHaveTransaction({
                from: liquidator.address,
                to: pool.address,
                success: true,
            });
        });

        it('should reject liquidation with stale oracle', async () => {
            // Advance time to make oracle stale but not past due date
            blockchain.now = Math.floor(Date.now() / 1000) + 3700; // Just over 1 hour

            const result = await pool.sendLiquidate(
                liquidator.getSender(),
                registry.address
            );

            expect(result.transactions).toHaveTransaction({
                from: liquidator.address,
                to: pool.address,
                success: false,
                exitCode: 503, // Oracle stale
            });
        });

        it('should reject liquidation of non-existent loan', async () => {
            const result = await pool.sendLiquidate(
                liquidator.getSender(),
                borrower.address // No loan
            );

            expect(result.transactions).toHaveTransaction({
                from: liquidator.address,
                to: pool.address,
                success: false,
                exitCode: 420,
            });
        });
    });

    describe('Collateral Ratio Getter', () => {
        beforeEach(async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));
        });

        it('should return 0 for no loan', async () => {
            const ratio = await pool.getCollateralRatio(borrower.address);
            expect(ratio).toBe(0);
        });

        it('should return -1 when oracle is stale', async () => {
            // Create loan first
            await pool.sendBorrow(borrower.getSender(), 150000n, 100000n, toNano('0.2'));

            // Make oracle stale
            blockchain.now = Math.floor(Date.now() / 1000) + 3700;

            const ratio = await pool.getCollateralRatio(registry.address);
            expect(ratio).toBe(-1);
        });

        it('should calculate correct ratio with collateral', async () => {
            // Borrow 150000 sat with 200000 sat collateral
            // At $60k: debt = $90, collateral = $120
            // Ratio = 120/90 * 100 = 133%
            await pool.sendBorrow(borrower.getSender(), 150000n, 0n, toNano('0.2'));
            await pool.sendAddCollateral(borrower.getSender(), 200000n);

            const loan = await pool.getLoan(borrower.address);
            // Debt USD is calculated at borrow time
            const debtUsd = loan.debtUsd;

            // Collateral USD = 200000 * 6000000 / 100000000 = 12000 cents = $120
            // Ratio = 12000 / debtUsd * 100
            const expectedRatio = Number((12000n * 100n) / debtUsd);

            const ratio = await pool.getCollateralRatio(registry.address);
            expect(ratio).toBeCloseTo(expectedRatio, -1); // Allow some rounding
        });
    });

    describe('Getters with Oracle Integration', () => {
        beforeEach(async () => {
            await pool.sendDeposit(lender.getSender(), DEPOSIT_AMOUNT);
            await pool.sendUpdatePrice(oracle.getSender(), BTC_PRICE, toNano('0.05'));
        });

        it('should return 0 for max loan BTC when oracle stale', async () => {
            blockchain.now = Math.floor(Date.now() / 1000) + 3700;

            const maxBtc = await pool.getMaxLoanBtc(500);
            expect(maxBtc).toBe(0n);
        });

        it('should return correct pool stats after operations', async () => {
            // Borrow some
            await pool.sendBorrow(borrower.getSender(), 100000n, 0n, toNano('0.2'));

            const stats = await pool.getPoolStats();
            expect(stats.deposits).toBe(DEPOSIT_AMOUNT);
            expect(stats.borrowed).toBe(100000n);
            // Insurance = 0.5% of borrowed = 500 sat
            expect(stats.insurance).toBe(500n);
        });

        it('should return correct available liquidity', async () => {
            await pool.sendBorrow(borrower.getSender(), 100000n, 0n, toNano('0.2'));

            const liquidity = await pool.getAvailableLiquidity();
            expect(liquidity).toBe(DEPOSIT_AMOUNT - 100000n);
        });

        // TODO: Fix hasActiveLoan helper typing for SandboxContract
        it.skip('should check if user has active loan', async () => {
            // expect(await pool.hasActiveLoan(borrower.address)).toBe(false);
            // await pool.sendBorrow(borrower.getSender(), 100000n, 0n, toNano('0.2'));
            // expect(await pool.hasActiveLoan(borrower.address)).toBe(true);
        });

        it('should return loan details correctly', async () => {
            const borrowAmount = 150000n;
            await pool.sendBorrow(borrower.getSender(), borrowAmount, 0n, toNano('0.2'));

            const loan = await pool.getLoan(borrower.address);

            // Amount minus 0.5% insurance fee
            const expectedAmount = borrowAmount - (borrowAmount / 200n);
            // Actual stored amount is the full borrow amount
            expect(loan.amountSat).toBe(borrowAmount);

            // Due date should be ~30 days from now
            const now = Math.floor(Date.now() / 1000);
            expect(loan.dueDate).toBeGreaterThan(now);
            expect(loan.dueDate).toBeLessThanOrEqual(now + 30 * 24 * 3600 + 60);

            // Debt USD = borrowAmount * btcPrice / 100000000
            const expectedDebtUsd = (borrowAmount * BTC_PRICE) / 100000000n;
            expect(loan.debtUsd).toBe(expectedDebtUsd);
        });
    });
});
