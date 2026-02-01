import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano, beginCell, Address } from '@ton/core';
import { PriceOracle, priceOracleConfigToCell } from '../wrappers/PriceOracle';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('PriceOracle', () => {
    let code: Cell;

    beforeAll(async () => {
        code = await compile('PriceOracle');
    });

    let blockchain: Blockchain;
    let deployer: SandboxContract<TreasuryContract>;
    let admin: SandboxContract<TreasuryContract>;
    let oracle1: SandboxContract<TreasuryContract>;
    let oracle2: SandboxContract<TreasuryContract>;
    let oracle3: SandboxContract<TreasuryContract>;
    let unauthorized: SandboxContract<TreasuryContract>;
    let priceOracle: SandboxContract<PriceOracle>;

    // BTC price: $60,000 = 6000000 cents
    const INITIAL_PRICE = 6000000n;
    const STALENESS_THRESHOLD = 3600; // 1 hour in seconds

    beforeEach(async () => {
        blockchain = await Blockchain.create();

        deployer = await blockchain.treasury('deployer');
        admin = await blockchain.treasury('admin');
        oracle1 = await blockchain.treasury('oracle1');
        oracle2 = await blockchain.treasury('oracle2');
        oracle3 = await blockchain.treasury('oracle3');
        unauthorized = await blockchain.treasury('unauthorized');

        priceOracle = blockchain.openContract(
            PriceOracle.createFromConfig(
                {
                    admin: admin.address,
                    initialPrice: 0n, // No initial price
                },
                code
            )
        );

        const deployResult = await priceOracle.sendDeploy(deployer.getSender(), toNano('0.1'));
        expect(deployResult.transactions).toHaveTransaction({
            from: deployer.address,
            to: priceOracle.address,
            deploy: true,
            success: true,
        });
    });

    describe('Deployment', () => {
        it('should deploy with correct initial config', async () => {
            const adminAddr = await priceOracle.getAdmin();
            expect(adminAddr.equals(admin.address)).toBe(true);

            const price = await priceOracle.getBtcUsdPrice();
            expect(price).toBe(0n);

            const isValid = await priceOracle.isPriceValid();
            expect(isValid).toBe(false);
        });

        it('should deploy with initial price if provided', async () => {
            const oracleWithPrice = blockchain.openContract(
                PriceOracle.createFromConfig(
                    {
                        admin: admin.address,
                        initialPrice: INITIAL_PRICE,
                    },
                    code
                )
            );

            await oracleWithPrice.sendDeploy(deployer.getSender(), toNano('0.1'));
            const price = await oracleWithPrice.getBtcUsdPrice();
            expect(price).toBe(INITIAL_PRICE);
        });
    });

    describe('Add/Remove Oracle (Admin Only)', () => {
        it('should allow admin to add oracle', async () => {
            const result = await priceOracle.sendAddOracle(
                admin.getSender(),
                toNano('0.05'),
                oracle1.address
            );

            expect(result.transactions).toHaveTransaction({
                from: admin.address,
                to: priceOracle.address,
                success: true,
            });

            const isOracle = await priceOracle.isAuthorizedOracle(oracle1.address);
            expect(isOracle).toBe(true);
        });

        it('should reject add oracle from non-admin', async () => {
            const result = await priceOracle.sendAddOracle(
                unauthorized.getSender(),
                toNano('0.05'),
                oracle1.address
            );

            expect(result.transactions).toHaveTransaction({
                from: unauthorized.address,
                to: priceOracle.address,
                success: false,
                exitCode: 403,
            });
        });

        it('should allow admin to remove oracle', async () => {
            // First add oracle
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            expect(await priceOracle.isAuthorizedOracle(oracle1.address)).toBe(true);

            // Then remove
            const result = await priceOracle.sendRemoveOracle(
                admin.getSender(),
                toNano('0.05'),
                oracle1.address
            );

            expect(result.transactions).toHaveTransaction({
                from: admin.address,
                to: priceOracle.address,
                success: true,
            });

            const isOracle = await priceOracle.isAuthorizedOracle(oracle1.address);
            expect(isOracle).toBe(false);
        });

        it('should reject remove oracle from non-admin', async () => {
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);

            const result = await priceOracle.sendRemoveOracle(
                unauthorized.getSender(),
                toNano('0.05'),
                oracle1.address
            );

            expect(result.transactions).toHaveTransaction({
                from: unauthorized.address,
                to: priceOracle.address,
                success: false,
                exitCode: 403,
            });
        });
    });

    describe('Update Price', () => {
        beforeEach(async () => {
            // Add three oracles for median calculation
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);
        });

        it('should accept price update from authorized oracle', async () => {
            const result = await priceOracle.sendUpdatePrice(
                oracle1.getSender(),
                toNano('0.05'),
                INITIAL_PRICE
            );

            expect(result.transactions).toHaveTransaction({
                from: oracle1.address,
                to: priceOracle.address,
                success: true,
            });

            // Check oracle's individual price is stored
            const oracleData = await priceOracle.getOraclePrice(oracle1.address);
            expect(oracleData.price).toBe(INITIAL_PRICE);
        });

        it('should reject price update from unauthorized address', async () => {
            const result = await priceOracle.sendUpdatePrice(
                unauthorized.getSender(),
                toNano('0.05'),
                INITIAL_PRICE
            );

            expect(result.transactions).toHaveTransaction({
                from: unauthorized.address,
                to: priceOracle.address,
                success: false,
                exitCode: 401,
            });
        });

        it('should reject zero price', async () => {
            const result = await priceOracle.sendUpdatePrice(
                oracle1.getSender(),
                toNano('0.05'),
                0n
            );

            expect(result.transactions).toHaveTransaction({
                from: oracle1.address,
                to: priceOracle.address,
                success: false,
                exitCode: 402,
            });
        });
    });

    describe('Median Calculation with 3+ Oracles', () => {
        beforeEach(async () => {
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);
        });

        it('should calculate median price with 3 oracles', async () => {
            // Prices: 59000, 60000, 61000 -> median should be 60000
            const price1 = 5900000n; // $59,000
            const price2 = 6000000n; // $60,000
            const price3 = 6100000n; // $61,000

            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), price1);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), price2);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), price3);

            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(price2); // Median

            const activeCount = await priceOracle.getActiveOracleCount();
            expect(activeCount).toBe(3);
        });

        it('should not update consensus with less than 3 oracles reporting', async () => {
            // Only 2 oracles report
            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), 6000000n);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), 6100000n);

            // Consensus price should still be 0 (initial)
            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(0n);

            const activeCount = await priceOracle.getActiveOracleCount();
            expect(activeCount).toBe(2);
        });

        it('should handle outlier prices correctly via median', async () => {
            // One oracle reports wild price
            const normalPrice1 = 6000000n;
            const normalPrice2 = 6010000n;
            const outlierPrice = 10000000n; // Way too high

            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), normalPrice1);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), normalPrice2);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), outlierPrice);

            // Median should ignore the outlier
            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(normalPrice2); // Middle value
        });
    });

    describe('Price Deviation Check (>10% rejected)', () => {
        beforeEach(async () => {
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);

            // Set initial consensus price
            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), INITIAL_PRICE);
        });

        it('should accept price within 10% deviation', async () => {
            // 5% increase is acceptable
            const newPrice = 6300000n; // $63,000 (5% up from $60,000)

            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), newPrice);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), newPrice);
            const result = await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), newPrice);

            expect(result.transactions).toHaveTransaction({
                from: oracle3.address,
                to: priceOracle.address,
                success: true,
            });

            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(newPrice);
        });

        it('should reject price with >10% deviation', async () => {
            // 15% increase should be rejected
            const badPrice = 6900000n; // $69,000 (15% up from $60,000)

            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), badPrice);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), badPrice);
            const result = await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), badPrice);

            expect(result.transactions).toHaveTransaction({
                from: oracle3.address,
                to: priceOracle.address,
                success: false,
                exitCode: 403, // Deviation check failed
            });

            // Consensus should remain at original price
            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(INITIAL_PRICE);
        });

        it('should accept first price (no deviation check)', async () => {
            // Deploy new oracle without initial price
            const freshOracle = blockchain.openContract(
                PriceOracle.createFromConfig({ admin: admin.address }, code)
            );
            await freshOracle.sendDeploy(deployer.getSender(), toNano('0.1'));

            await freshOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await freshOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await freshOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);

            // Any price should be accepted as first
            const result1 = await freshOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), INITIAL_PRICE);
            const result2 = await freshOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), INITIAL_PRICE);
            const result3 = await freshOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), INITIAL_PRICE);

            expect(result3.transactions).toHaveTransaction({
                from: oracle3.address,
                to: freshOracle.address,
                success: true,
            });
        });
    });

    describe('Price Staleness (>1 hour)', () => {
        beforeEach(async () => {
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);

            // Set initial price
            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), INITIAL_PRICE);
        });

        it('should report price as valid when fresh', async () => {
            const isValid = await priceOracle.isPriceValid();
            expect(isValid).toBe(true);

            const priceAge = await priceOracle.getPriceAge();
            expect(priceAge).toBeLessThan(BigInt(STALENESS_THRESHOLD));
        });

        it('should report price as stale after 1 hour', async () => {
            // Advance blockchain time by more than 1 hour
            blockchain.now = Math.floor(Date.now() / 1000) + STALENESS_THRESHOLD + 60;

            const isValid = await priceOracle.isPriceValid();
            expect(isValid).toBe(false);

            const priceAge = await priceOracle.getPriceAge();
            expect(priceAge).toBeGreaterThan(BigInt(STALENESS_THRESHOLD));
        });

        it('should exclude stale oracle prices from median', async () => {
            // Set current time
            const now = Math.floor(Date.now() / 1000);
            blockchain.now = now;

            // All oracles report same price
            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), INITIAL_PRICE);

            let activeCount = await priceOracle.getActiveOracleCount();
            expect(activeCount).toBe(3);

            // Advance time past staleness threshold
            blockchain.now = now + STALENESS_THRESHOLD + 60;

            activeCount = await priceOracle.getActiveOracleCount();
            expect(activeCount).toBe(0);
        });
    });

    describe('Getters', () => {
        beforeEach(async () => {
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle1.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle2.address);
            await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracle3.address);

            await priceOracle.sendUpdatePrice(oracle1.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle2.getSender(), toNano('0.05'), INITIAL_PRICE);
            await priceOracle.sendUpdatePrice(oracle3.getSender(), toNano('0.05'), INITIAL_PRICE);
        });

        it('should return correct BTC/USD price', async () => {
            const price = await priceOracle.getBtcUsdPrice();
            expect(price).toBe(INITIAL_PRICE);
        });

        it('should return correct last update timestamp', async () => {
            const lastUpdate = await priceOracle.getLastUpdate();
            expect(lastUpdate).toBeGreaterThan(0n);
        });

        it('should return correct admin address', async () => {
            const adminAddr = await priceOracle.getAdmin();
            expect(adminAddr.equals(admin.address)).toBe(true);
        });

        it('should correctly identify authorized oracles', async () => {
            expect(await priceOracle.isAuthorizedOracle(oracle1.address)).toBe(true);
            expect(await priceOracle.isAuthorizedOracle(oracle2.address)).toBe(true);
            expect(await priceOracle.isAuthorizedOracle(oracle3.address)).toBe(true);
            expect(await priceOracle.isAuthorizedOracle(unauthorized.address)).toBe(false);
        });

        it('should return correct oracle price data', async () => {
            const oracleData = await priceOracle.getOraclePrice(oracle1.address);
            expect(oracleData.price).toBe(INITIAL_PRICE);
            expect(oracleData.timestamp).toBeGreaterThan(0n);
        });

        it('should return correct oracle status', async () => {
            const status = await priceOracle.getOracleStatus();
            expect(status.consensusPrice).toBe(INITIAL_PRICE);
            expect(status.activeOracles).toBe(3);
            expect(status.isValid).toBe(true);
        });

        it('should return zero for non-oracle price query', async () => {
            const oracleData = await priceOracle.getOraclePrice(unauthorized.address);
            expect(oracleData.price).toBe(0n);
            expect(oracleData.timestamp).toBe(0n);
        });
    });

    describe('Set Admin', () => {
        it('should allow admin to set new admin', async () => {
            const newAdmin = await blockchain.treasury('newAdmin');

            const result = await priceOracle.sendSetAdmin(
                admin.getSender(),
                toNano('0.05'),
                newAdmin.address
            );

            expect(result.transactions).toHaveTransaction({
                from: admin.address,
                to: priceOracle.address,
                success: true,
            });

            const currentAdmin = await priceOracle.getAdmin();
            expect(currentAdmin.equals(newAdmin.address)).toBe(true);
        });

        it('should reject set admin from non-admin', async () => {
            const newAdmin = await blockchain.treasury('newAdmin');

            const result = await priceOracle.sendSetAdmin(
                unauthorized.getSender(),
                toNano('0.05'),
                newAdmin.address
            );

            expect(result.transactions).toHaveTransaction({
                from: unauthorized.address,
                to: priceOracle.address,
                success: false,
                exitCode: 403,
            });
        });
    });
});
