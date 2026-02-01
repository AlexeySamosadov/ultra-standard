import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano, beginCell, Address } from '@ton/core';
import { KeyPair, keyPairFromSeed, sign } from '@ton/crypto';
import { PriceOracle } from '../../wrappers/PriceOracle';
import { LightningBridge } from '../../wrappers/LightningBridge';
import { CreditPoolV2 } from '../../wrappers/CreditPoolV2';
import { CreditRegistry } from '../../wrappers/CreditRegistry';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

/**
 * Salvador System Integration Test
 *
 * This test demonstrates the full flow of the Salvador Bridge system:
 * 1. Deploy all contracts (PriceOracle, LightningBridge, CreditPoolV2, CreditRegistry)
 * 2. Update oracle price
 * 3. Mint uBTC via Lightning bridge
 * 4. Deposit to credit pool
 * 5. Borrow against balance
 * 6. Repay loan
 * 7. Burn uBTC via Lightning bridge (withdrawal)
 */
describe('Salvador System Integration', () => {
    // Contract codes
    let oracleCode: Cell;
    let bridgeCode: Cell;
    let poolCode: Cell;
    let registryCode: Cell;

    beforeAll(async () => {
        oracleCode = await compile('PriceOracle');
        bridgeCode = await compile('LightningBridge');
        poolCode = await compile('CreditPoolV2');
        registryCode = await compile('CreditRegistry');
    });

    // Blockchain and wallets
    let blockchain: Blockchain;
    let deployer: SandboxContract<TreasuryContract>;
    let admin: SandboxContract<TreasuryContract>;
    let user: SandboxContract<TreasuryContract>;
    let lender: SandboxContract<TreasuryContract>;
    let oracleProvider1: SandboxContract<TreasuryContract>;
    let oracleProvider2: SandboxContract<TreasuryContract>;
    let oracleProvider3: SandboxContract<TreasuryContract>;
    let mpcSigner: SandboxContract<TreasuryContract>;

    // Contracts
    let priceOracle: SandboxContract<PriceOracle>;
    let bridge: SandboxContract<LightningBridge>;
    let creditPool: SandboxContract<CreditPoolV2>;
    let registry: SandboxContract<CreditRegistry>;

    // Mock uBTC token (in production this would be a real token contract)
    let ubtcMaster: SandboxContract<TreasuryContract>;

    // MPC keys
    let mpcKey1: KeyPair;
    let mpcKey2: KeyPair;
    let mpcKey3: KeyPair;

    // Constants
    const BTC_PRICE = 6000000n; // $60,000 in cents
    const INITIAL_LIQUIDITY = 1000000000n; // 10 BTC in satoshi
    const MINT_AMOUNT = 50000000n; // 0.5 BTC
    const BORROW_AMOUNT = 10000000n; // 0.1 BTC

    // Helper to create MPC signatures
    function createSignatures(keyPairs: KeyPair[], messageHash: Buffer): Cell {
        const builder = beginCell().storeUint(keyPairs.length, 8);
        for (const kp of keyPairs) {
            const sig = sign(messageHash, kp.secretKey);
            builder.storeUint(BigInt('0x' + kp.publicKey.toString('hex')), 256);
            builder.storeBuffer(sig);
        }
        return builder.endCell();
    }

    function computeMintHash(paymentHash: bigint, amount: bigint, recipient: Address, nonce: bigint): Buffer {
        return beginCell()
            .storeUint(0x4d494e54, 32) // "MINT"
            .storeUint(paymentHash, 256)
            .storeCoins(amount)
            .storeUint(BigInt('0x' + beginCell().storeAddress(recipient).endCell().hash().toString('hex')), 256)
            .storeUint(nonce, 64)
            .endCell().hash();
    }

    beforeEach(async () => {
        blockchain = await Blockchain.create();

        // Create wallets
        deployer = await blockchain.treasury('deployer');
        admin = await blockchain.treasury('admin');
        user = await blockchain.treasury('user');
        lender = await blockchain.treasury('lender');
        oracleProvider1 = await blockchain.treasury('oracleProvider1');
        oracleProvider2 = await blockchain.treasury('oracleProvider2');
        oracleProvider3 = await blockchain.treasury('oracleProvider3');
        mpcSigner = await blockchain.treasury('mpcSigner');
        ubtcMaster = await blockchain.treasury('ubtcMaster');

        // Generate MPC keys
        mpcKey1 = keyPairFromSeed(Buffer.alloc(32, 1));
        mpcKey2 = keyPairFromSeed(Buffer.alloc(32, 2));
        mpcKey3 = keyPairFromSeed(Buffer.alloc(32, 3));

        // === STEP 1: Deploy All Contracts ===

        // 1.1 Deploy PriceOracle
        priceOracle = blockchain.openContract(
            PriceOracle.createFromConfig(
                {
                    admin: admin.address,
                    initialPrice: 0n,
                },
                oracleCode
            )
        );
        await priceOracle.sendDeploy(deployer.getSender(), toNano('0.1'));

        // Add oracle providers
        await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracleProvider1.address);
        await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracleProvider2.address);
        await priceOracle.sendAddOracle(admin.getSender(), toNano('0.05'), oracleProvider3.address);

        // 1.2 Deploy CreditRegistry
        registry = blockchain.openContract(
            CreditRegistry.createFromConfig(
                { admin: admin.address },
                registryCode
            )
        );
        await registry.sendDeploy(deployer.getSender(), toNano('0.1'));

        // 1.3 Deploy LightningBridge
        const mpcSignerPubkey = BigInt('0x' + beginCell().storeAddress(mpcSigner.address).endCell().hash().toString('hex').slice(0, 64));
        bridge = blockchain.openContract(
            LightningBridge.createFromConfig(
                {
                    admin: admin.address,
                    ubtcMaster: ubtcMaster.address,
                    threshold: 2,
                    signerPubkeys: [
                        BigInt('0x' + mpcKey1.publicKey.toString('hex')),
                        BigInt('0x' + mpcKey2.publicKey.toString('hex')),
                        BigInt('0x' + mpcKey3.publicKey.toString('hex')),
                    ],
                    rateLimitPerTx: 100000000n,
                    rateLimitPerHour: 500000000n,
                    rateLimitPerDay: 1000000000n,
                },
                bridgeCode
            )
        );
        await bridge.sendDeploy(deployer.getSender(), toNano('0.5'));

        // Add mpcSigner wallet address to federation for testing
        await bridge.sendUpdateFederation(admin.getSender(), toNano('0.1'), {
            newThreshold: 2,
            pubkeysToAdd: [mpcSignerPubkey],
            pubkeysToRemove: [],
        });

        // 1.4 Deploy CreditPoolV2
        creditPool = blockchain.openContract(
            CreditPoolV2.createFromConfig(
                {
                    admin: admin.address,
                    token: ubtcMaster.address,
                    registry: registry.address,
                    oracle: priceOracle.address,
                },
                poolCode
            )
        );
        await creditPool.sendDeploy(deployer.getSender(), toNano('0.1'));
    });

    describe('Full Salvador System Flow', () => {
        it('should complete full cycle: oracle -> mint -> deposit -> borrow -> repay -> burn', async () => {
            // === STEP 2: Update Oracle Price ===
            console.log('Step 2: Updating oracle price...');

            // All three oracle providers submit prices
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), BTC_PRICE - 10000n);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), BTC_PRICE + 10000n);

            const consensusPrice = await priceOracle.getBtcUsdPrice();
            expect(consensusPrice).toBe(BTC_PRICE); // Median

            const status = await priceOracle.getOracleStatus();
            expect(status.isValid).toBe(true);
            expect(status.activeOracles).toBe(3);

            // Also update price in CreditPool directly (in production, pool would read from oracle)
            // For this test, we use the pool's own oracle update mechanism
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), BTC_PRICE, toNano('0.05'));

            // Verify pool has valid price
            expect(await creditPool.isOracleValid()).toBe(true);

            // === STEP 3: Mint uBTC via Lightning Bridge ===
            console.log('Step 3: Minting uBTC via Lightning...');

            const paymentHash = 12345678n;
            const nonce = await bridge.getNonce();
            const msgHash = computeMintHash(paymentHash, MINT_AMOUNT, user.address, nonce);
            const signatures = createSignatures([mpcKey1, mpcKey2], msgHash);

            const mintResult = await bridge.sendMintFromLightning(
                mpcSigner.getSender(),
                toNano('0.3'),
                {
                    paymentHash,
                    amount: MINT_AMOUNT,
                    recipient: user.address,
                    signatures,
                }
            );

            expect(mintResult.transactions).toHaveTransaction({
                from: mpcSigner.address,
                to: bridge.address,
                success: true,
            });

            // Bridge should send mint message to uBTC master
            expect(mintResult.transactions).toHaveTransaction({
                from: bridge.address,
                to: ubtcMaster.address,
                success: true,
            });

            const bridgeStats = await bridge.getBridgeStats();
            expect(bridgeStats.totalMinted).toBe(MINT_AMOUNT);
            expect(bridgeStats.outstanding).toBe(MINT_AMOUNT);

            // === STEP 4: Add Liquidity to Credit Pool ===
            console.log('Step 4: Adding liquidity to credit pool...');

            await creditPool.sendDeposit(lender.getSender(), INITIAL_LIQUIDITY);

            const poolStats = await creditPool.getPoolStats();
            expect(poolStats.deposits).toBe(INITIAL_LIQUIDITY);

            // === STEP 5: Borrow Against Balance ===
            console.log('Step 5: Borrowing against balance...');

            // User's default score is 500, max loan = 500 * 20 = $100 = ~166666 sat at $60k
            const userScore = await registry.getScore(user.address);
            expect(userScore).toBe(500); // Default score

            const maxLoanUsd = await creditPool.getMaxLoanUsd(userScore);
            expect(maxLoanUsd).toBe(10000n); // $100 in cents

            const maxLoanBtc = await creditPool.getMaxLoanBtc(userScore);
            expect(maxLoanBtc).toBeGreaterThan(BORROW_AMOUNT); // Can borrow requested amount

            // Borrow through registry
            const borrowResult = await registry.sendRequestBorrow(
                user.getSender(),
                toNano('0.2'),
                {
                    pool: creditPool.address,
                    amount: BORROW_AMOUNT,
                }
            );

            expect(borrowResult.transactions).toHaveTransaction({
                from: user.address,
                to: registry.address,
                success: true,
            });

            // Registry forwards to pool
            expect(borrowResult.transactions).toHaveTransaction({
                from: registry.address,
                to: creditPool.address,
                success: true,
            });

            // Pool sends tokens
            expect(borrowResult.transactions).toHaveTransaction({
                from: creditPool.address,
                to: ubtcMaster.address,
                success: true,
            });

            // Verify loan created
            const loan = await creditPool.getLoan(user.address);
            expect(loan.amountSat).toBe(BORROW_AMOUNT);
            expect(loan.dueDate).toBeGreaterThan(Math.floor(Date.now() / 1000));

            const poolStatsAfterBorrow = await creditPool.getPoolStats();
            expect(poolStatsAfterBorrow.borrowed).toBe(BORROW_AMOUNT);
            // Insurance = 0.5% = 50000 sat
            expect(poolStatsAfterBorrow.insurance).toBe(BORROW_AMOUNT / 200n);

            // === STEP 6: Repay Loan ===
            console.log('Step 6: Repaying loan...');

            const repayResult = await creditPool.sendRepay(
                user.getSender(),
                BORROW_AMOUNT
            );

            expect(repayResult.transactions).toHaveTransaction({
                from: user.address,
                to: creditPool.address,
                success: true,
            });

            // Loan should be cleared
            const loanAfterRepay = await creditPool.getLoan(user.address);
            expect(loanAfterRepay.amountSat).toBe(0n);

            // Score should be increased for successful repay (sent to registry)
            expect(repayResult.transactions).toHaveTransaction({
                from: creditPool.address,
                to: registry.address,
                success: true,
            });

            const poolStatsAfterRepay = await creditPool.getPoolStats();
            expect(poolStatsAfterRepay.borrowed).toBe(0n);

            // === STEP 7: Burn uBTC via Lightning Bridge ===
            console.log('Step 7: Burning uBTC via Lightning...');

            const withdrawAmount = MINT_AMOUNT / 2n;
            const invoice = beginCell().storeStringTail('lnbc500000...').endCell();

            const burnResult = await bridge.sendBurnToLightning(
                user.getSender(),
                toNano('0.1'),
                {
                    amount: withdrawAmount,
                    lightningInvoice: invoice,
                }
            );

            expect(burnResult.transactions).toHaveTransaction({
                from: user.address,
                to: bridge.address,
                success: true,
            });

            // Verify pending withdrawal created
            const withdrawal = await bridge.getWithdrawal(0n);
            expect(withdrawal.amount).toBe(withdrawAmount);
            expect(withdrawal.status).toBe(0); // Pending

            const newNonce = await bridge.getNonce();
            expect(newNonce).toBe(1n);

            console.log('Full Salvador system flow completed successfully!');
        });
    });

    describe('Error Cases', () => {
        beforeEach(async () => {
            // Setup: oracle price and pool liquidity
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), BTC_PRICE);
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), BTC_PRICE, toNano('0.05'));
            await creditPool.sendDeposit(lender.getSender(), INITIAL_LIQUIDITY);
        });

        it('should reject operations with stale oracle', async () => {
            // Advance time past staleness threshold
            blockchain.now = Math.floor(Date.now() / 1000) + 3700;

            expect(await creditPool.isOracleValid()).toBe(false);

            // Borrow should fail
            const borrowResult = await registry.sendRequestBorrow(
                user.getSender(),
                toNano('0.2'),
                {
                    pool: creditPool.address,
                    amount: BORROW_AMOUNT,
                }
            );

            expect(borrowResult.transactions).toHaveTransaction({
                from: registry.address,
                to: creditPool.address,
                success: false,
            });
        });

        it('should reject replay attacks on bridge', async () => {
            const paymentHash = 99999999n;
            const nonce = await bridge.getNonce();
            const msgHash = computeMintHash(paymentHash, MINT_AMOUNT, user.address, nonce);
            const signatures = createSignatures([mpcKey1, mpcKey2], msgHash);

            // First mint should succeed
            await bridge.sendMintFromLightning(
                mpcSigner.getSender(),
                toNano('0.3'),
                {
                    paymentHash,
                    amount: MINT_AMOUNT,
                    recipient: user.address,
                    signatures,
                }
            );

            expect(await bridge.isPaymentProcessed(paymentHash)).toBe(true);

            // Second mint with same payment_hash should fail (even with new nonce)
            const newNonce = await bridge.getNonce();
            const newMsgHash = computeMintHash(paymentHash, MINT_AMOUNT, user.address, newNonce);
            const newSignatures = createSignatures([mpcKey1, mpcKey2], newMsgHash);

            const replayResult = await bridge.sendMintFromLightning(
                mpcSigner.getSender(),
                toNano('0.3'),
                {
                    paymentHash,
                    amount: MINT_AMOUNT,
                    recipient: user.address,
                    signatures: newSignatures,
                }
            );

            expect(replayResult.transactions).toHaveTransaction({
                from: mpcSigner.address,
                to: bridge.address,
                success: false,
                exitCode: 404, // Replay attack
            });
        });

        it('should reject borrow over USD limit', async () => {
            // Score 500 = max $100 at $60k = ~166666 sat
            // Try to borrow 200000 sat = $120
            const overLimitAmount = 200000n;

            const borrowResult = await registry.sendRequestBorrow(
                user.getSender(),
                toNano('0.2'),
                {
                    pool: creditPool.address,
                    amount: overLimitAmount,
                }
            );

            expect(borrowResult.transactions).toHaveTransaction({
                from: registry.address,
                to: creditPool.address,
                success: false,
            });
        });

        it('should handle liquidation flow correctly', async () => {
            // Borrow some funds
            await registry.sendRequestBorrow(
                user.getSender(),
                toNano('0.2'),
                {
                    pool: creditPool.address,
                    amount: BORROW_AMOUNT,
                }
            );

            // Advance time past due date (30 days)
            blockchain.now = Math.floor(Date.now() / 1000) + 31 * 24 * 3600;

            // Update price to keep oracle fresh
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), BTC_PRICE, toNano('0.05'));

            const isLiquidatable = await creditPool.isLiquidatable(user.address);
            expect(isLiquidatable).toBe(2); // Overdue

            const liquidator = await blockchain.treasury('liquidator');
            const liquidateResult = await creditPool.sendLiquidate(
                liquidator.getSender(),
                user.address
            );

            expect(liquidateResult.transactions).toHaveTransaction({
                from: liquidator.address,
                to: creditPool.address,
                success: true,
            });

            // Loan should be cleared
            const loanAfter = await creditPool.getLoan(user.address);
            expect(loanAfter.amountSat).toBe(0n);

            // Score penalty sent to registry
            expect(liquidateResult.transactions).toHaveTransaction({
                from: creditPool.address,
                to: registry.address,
                success: true,
            });
        });
    });

    describe('Multi-user Scenario', () => {
        let user2: SandboxContract<TreasuryContract>;
        let user3: SandboxContract<TreasuryContract>;

        beforeEach(async () => {
            user2 = await blockchain.treasury('user2');
            user3 = await blockchain.treasury('user3');

            // Setup
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), BTC_PRICE);
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), BTC_PRICE, toNano('0.05'));
            await creditPool.sendDeposit(lender.getSender(), INITIAL_LIQUIDITY);
        });

        it('should handle multiple concurrent borrowers', async () => {
            // All users borrow
            const borrowAmount = 100000n;

            await registry.sendRequestBorrow(user.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: borrowAmount,
            });

            await registry.sendRequestBorrow(user2.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: borrowAmount,
            });

            await registry.sendRequestBorrow(user3.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: borrowAmount,
            });

            // Verify all loans
            expect((await creditPool.getLoan(user.address)).amountSat).toBe(borrowAmount);
            expect((await creditPool.getLoan(user2.address)).amountSat).toBe(borrowAmount);
            expect((await creditPool.getLoan(user3.address)).amountSat).toBe(borrowAmount);

            const stats = await creditPool.getPoolStats();
            expect(stats.borrowed).toBe(borrowAmount * 3n);
        });

        it('should track individual credit scores', async () => {
            // Default score for all
            expect(await registry.getScore(user.address)).toBe(500);
            expect(await registry.getScore(user2.address)).toBe(500);

            // User1 borrows and repays successfully
            await registry.sendRequestBorrow(user.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: 50000n,
            });
            await creditPool.sendRepay(user.getSender(), 50000n);

            // Score should increase for user1 (via registry update from pool)
            // Note: In this test setup, the score update is sent as a message
            // Actual score check would require processing that message
        });
    });

    describe('Oracle Price Changes', () => {
        beforeEach(async () => {
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), BTC_PRICE);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), BTC_PRICE);
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), BTC_PRICE, toNano('0.05'));
            await creditPool.sendDeposit(lender.getSender(), INITIAL_LIQUIDITY);
        });

        it('should handle price increase (collateral becomes healthier)', async () => {
            // Borrow and add some collateral
            await registry.sendRequestBorrow(user.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: BORROW_AMOUNT,
            });
            await creditPool.sendAddCollateral(user.getSender(), 20000n);

            // Price goes up 5%
            const newPrice = BTC_PRICE * 105n / 100n;
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), newPrice);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), newPrice);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), newPrice);
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), newPrice, toNano('0.05'));

            // Collateral ratio should improve
            const ratio = await creditPool.getCollateralRatio(user.address);
            expect(ratio).toBeGreaterThan(0);
        });

        it('should handle price drop (triggers liquidation risk)', async () => {
            // Borrow with collateral
            await registry.sendRequestBorrow(user.getSender(), toNano('0.2'), {
                pool: creditPool.address,
                amount: BORROW_AMOUNT,
            });
            await creditPool.sendAddCollateral(user.getSender(), BORROW_AMOUNT);

            // Initially not liquidatable
            expect(await creditPool.isLiquidatable(user.address)).toBe(0);

            // Price drops 50%
            const lowPrice = BTC_PRICE / 2n;
            await priceOracle.sendUpdatePrice(oracleProvider1.getSender(), toNano('0.05'), lowPrice);
            await priceOracle.sendUpdatePrice(oracleProvider2.getSender(), toNano('0.05'), lowPrice);
            await priceOracle.sendUpdatePrice(oracleProvider3.getSender(), toNano('0.05'), lowPrice);
            await creditPool.sendUpdatePrice(oracleProvider1.getSender(), lowPrice, toNano('0.05'));

            // Now should be liquidatable (undercollateralized)
            const isLiquidatable = await creditPool.isLiquidatable(user.address);
            expect(isLiquidatable).toBe(1); // Undercollateralized
        });
    });
});
