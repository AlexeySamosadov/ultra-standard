import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode, Dictionary } from '@ton/core';

export type LightningBridgeConfig = {
    admin: Address;
    ubtcMaster: Address;
    threshold: number;       // MPC signature threshold
    signerPubkeys: bigint[]; // Initial signer public keys
    rateLimitPerTx: bigint;  // Max per transaction in satoshi
    rateLimitPerHour: bigint;
    rateLimitPerDay: bigint;
};

export function lightningBridgeConfigToCell(config: LightningBridgeConfig): Cell {
    // Build signers dict (pubkey -> 1)
    let signersDict = Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.Cell());
    for (const pubkey of config.signerPubkeys) {
        signersDict.set(pubkey, beginCell().storeUint(1, 1).endCell());
    }

    return beginCell()
        .storeAddress(config.admin)
        .storeAddress(config.ubtcMaster)
        .storeUint(0, 1)  // paused = false
        .storeUint(config.threshold, 8)
        .storeUint(config.signerPubkeys.length, 8)
        .storeUint(0, 120)  // total_minted
        .storeUint(0, 120)  // total_burned
        .storeUint(0, 64)   // nonce
        .storeRef(beginCell()
            .storeUint(config.rateLimitPerTx, 120)
            .storeUint(config.rateLimitPerHour, 120)
            .storeUint(config.rateLimitPerDay, 120)
            .storeUint(0, 120)  // hourly_volume
            .storeUint(0, 120)  // daily_volume
            .storeUint(0, 32)   // last_hour_reset
            .storeUint(0, 32)   // last_day_reset
            .endCell())
        .storeRef(beginCell()
            .storeDict(signersDict)
            .storeDict(null)  // pending_withdrawals
            .storeDict(null)  // processed_hashes
            .endCell())
        .endCell();
}

export const Opcodes = {
    mintFromLightning: 0xb0,
    burnToLightning: 0xb1,
    confirmWithdrawal: 0xb2,
    updateFederation: 0xb3,
    emergencyPause: 0xb4,
    emergencyUnpause: 0xb5,
    updateRateLimits: 0xb6,
    cancelWithdrawal: 0xb7,
};

export const Errors = {
    unauthorized: 401,
    paused: 402,
    invalidSignature: 403,
    replayAttack: 404,
    rateLimitExceeded: 405,
    insufficientThreshold: 406,
    withdrawalNotFound: 407,
    withdrawalTimeout: 408,
    invalidAmount: 409,
    zeroAddress: 410,
};

export class LightningBridge implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromAddress(address: Address) {
        return new LightningBridge(address);
    }

    static createFromConfig(config: LightningBridgeConfig, code: Cell, workchain = 0) {
        const data = lightningBridgeConfigToCell(config);
        const init = { code, data };
        return new LightningBridge(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    // Build MPC signatures cell for testing
    static buildSignaturesCell(signatures: Array<{ pubkey: bigint; signature: Buffer }>): Cell {
        let builder = beginCell().storeUint(signatures.length, 8);
        for (const sig of signatures) {
            builder.storeUint(sig.pubkey, 256);
            builder.storeBuffer(sig.signature);
        }
        return builder.endCell();
    }

    async sendMintFromLightning(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            paymentHash: bigint;
            amount: bigint;
            recipient: Address;
            signatures: Cell;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.mintFromLightning, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeUint(params.paymentHash, 256)
                .storeCoins(params.amount)
                .storeAddress(params.recipient)
                .storeRef(params.signatures)
                .endCell(),
        });
    }

    async sendBurnToLightning(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            amount: bigint;
            lightningInvoice: Cell;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.burnToLightning, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeCoins(params.amount)
                .storeRef(params.lightningInvoice)
                .endCell(),
        });
    }

    async sendConfirmWithdrawal(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            withdrawalId: bigint;
            preimage: bigint;
            signatures: Cell;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.confirmWithdrawal, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeUint(params.withdrawalId, 64)
                .storeUint(params.preimage, 256)
                .storeRef(params.signatures)
                .endCell(),
        });
    }

    async sendCancelWithdrawal(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        withdrawalId: bigint,
        queryId: bigint = 0n
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.cancelWithdrawal, 32)
                .storeUint(queryId, 64)
                .storeUint(withdrawalId, 64)
                .endCell(),
        });
    }

    async sendEmergencyPause(provider: ContractProvider, via: Sender, value: bigint, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.emergencyPause, 32)
                .storeUint(queryId, 64)
                .endCell(),
        });
    }

    async sendEmergencyUnpause(provider: ContractProvider, via: Sender, value: bigint, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.emergencyUnpause, 32)
                .storeUint(queryId, 64)
                .endCell(),
        });
    }

    async sendUpdateRateLimits(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            perTx: bigint;
            perHour: bigint;
            perDay: bigint;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.updateRateLimits, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeCoins(params.perTx)
                .storeCoins(params.perHour)
                .storeCoins(params.perDay)
                .endCell(),
        });
    }

    async sendUpdateFederation(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            newThreshold: number;
            pubkeysToAdd: bigint[];
            pubkeysToRemove: bigint[];
            queryId?: bigint;
        }
    ) {
        let builder = beginCell()
            .storeUint(Opcodes.updateFederation, 32)
            .storeUint(params.queryId ?? 0n, 64)
            .storeUint(params.newThreshold, 8)
            .storeUint(params.pubkeysToAdd.length, 8)
            .storeUint(params.pubkeysToRemove.length, 8);

        for (const pk of params.pubkeysToAdd) {
            builder.storeUint(pk, 256);
        }
        for (const pk of params.pubkeysToRemove) {
            builder.storeUint(pk, 256);
        }

        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: builder.endCell(),
        });
    }

    // Getters
    async getBridgeStats(provider: ContractProvider): Promise<{
        totalMinted: bigint;
        totalBurned: bigint;
        outstanding: bigint;
    }> {
        const result = await provider.get('get_bridge_stats', []);
        return {
            totalMinted: result.stack.readBigNumber(),
            totalBurned: result.stack.readBigNumber(),
            outstanding: result.stack.readBigNumber(),
        };
    }

    async getRateLimits(provider: ContractProvider): Promise<{
        perTx: bigint;
        perHour: bigint;
        perDay: bigint;
    }> {
        const result = await provider.get('get_rate_limits', []);
        return {
            perTx: result.stack.readBigNumber(),
            perHour: result.stack.readBigNumber(),
            perDay: result.stack.readBigNumber(),
        };
    }

    async getCurrentVolumes(provider: ContractProvider): Promise<{
        hourly: bigint;
        daily: bigint;
    }> {
        const result = await provider.get('get_current_volumes', []);
        return {
            hourly: result.stack.readBigNumber(),
            daily: result.stack.readBigNumber(),
        };
    }

    async getFederationConfig(provider: ContractProvider): Promise<{
        threshold: number;
        count: number;
    }> {
        const result = await provider.get('get_federation_config', []);
        return {
            threshold: result.stack.readNumber(),
            count: result.stack.readNumber(),
        };
    }

    async isPaused(provider: ContractProvider): Promise<boolean> {
        const result = await provider.get('is_paused', []);
        return result.stack.readNumber() !== 0;
    }

    async getWithdrawal(provider: ContractProvider, withdrawalId: bigint): Promise<{
        sender: Address | null;
        amount: bigint;
        timestamp: bigint;
        status: number;
    }> {
        const result = await provider.get('get_withdrawal', [
            { type: 'int', value: withdrawalId }
        ]);
        const senderSlice = result.stack.readCell().beginParse();
        let sender: Address | null = null;
        try {
            sender = senderSlice.loadAddress();
        } catch {}
        return {
            sender,
            amount: result.stack.readBigNumber(),
            timestamp: result.stack.readBigNumber(),
            status: result.stack.readNumber(),
        };
    }

    async isPaymentProcessed(provider: ContractProvider, paymentHash: bigint): Promise<boolean> {
        const result = await provider.get('is_payment_processed', [
            { type: 'int', value: paymentHash }
        ]);
        return result.stack.readNumber() !== 0;
    }

    async isFederationSigner(provider: ContractProvider, pubkey: bigint): Promise<boolean> {
        const result = await provider.get('is_federation_signer', [
            { type: 'int', value: pubkey }
        ]);
        return result.stack.readNumber() !== 0;
    }

    async getNonce(provider: ContractProvider): Promise<bigint> {
        const result = await provider.get('get_nonce', []);
        return result.stack.readBigNumber();
    }
}
