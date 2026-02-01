import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode, Dictionary } from '@ton/core';

export type PriceOracleConfig = {
    admin: Address;
    initialPrice?: bigint;  // BTC/USD price in cents (e.g., 6000000 = $60,000)
};

export function priceOracleConfigToCell(config: PriceOracleConfig): Cell {
    return beginCell()
        .storeAddress(config.admin)
        .storeUint(config.initialPrice ?? 0n, 64)  // price
        .storeUint(0, 32)  // last_update
        .storeDict(null)   // oracles dict
        .endCell();
}

export const Opcodes = {
    updatePrice: 0x70,
    addOracle: 0x71,
    removeOracle: 0x72,
    setAdmin: 0x73,
};

export class PriceOracle implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromAddress(address: Address) {
        return new PriceOracle(address);
    }

    static createFromConfig(config: PriceOracleConfig, code: Cell, workchain = 0) {
        const data = priceOracleConfigToCell(config);
        const init = { code, data };
        return new PriceOracle(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    async sendUpdatePrice(provider: ContractProvider, via: Sender, value: bigint, price: bigint, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.updatePrice, 32)
                .storeUint(queryId, 64)
                .storeUint(price, 64)
                .endCell(),
        });
    }

    async sendAddOracle(provider: ContractProvider, via: Sender, value: bigint, oracleAddr: Address, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.addOracle, 32)
                .storeUint(queryId, 64)
                .storeAddress(oracleAddr)
                .endCell(),
        });
    }

    async sendRemoveOracle(provider: ContractProvider, via: Sender, value: bigint, oracleAddr: Address, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.removeOracle, 32)
                .storeUint(queryId, 64)
                .storeAddress(oracleAddr)
                .endCell(),
        });
    }

    async sendSetAdmin(provider: ContractProvider, via: Sender, value: bigint, newAdmin: Address, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.setAdmin, 32)
                .storeUint(queryId, 64)
                .storeAddress(newAdmin)
                .endCell(),
        });
    }

    // Getters
    async getBtcUsdPrice(provider: ContractProvider): Promise<bigint> {
        const result = await provider.get('get_btc_usd_price', []);
        return result.stack.readBigNumber();
    }

    async getLastUpdate(provider: ContractProvider): Promise<bigint> {
        const result = await provider.get('get_last_update', []);
        return result.stack.readBigNumber();
    }

    async getPriceAge(provider: ContractProvider): Promise<bigint> {
        const result = await provider.get('get_price_age', []);
        return result.stack.readBigNumber();
    }

    async isPriceValid(provider: ContractProvider): Promise<boolean> {
        const result = await provider.get('is_price_valid', []);
        return result.stack.readNumber() !== 0;
    }

    async getAdmin(provider: ContractProvider): Promise<Address> {
        const result = await provider.get('get_admin', []);
        return result.stack.readAddress();
    }

    async isAuthorizedOracle(provider: ContractProvider, addr: Address): Promise<boolean> {
        const result = await provider.get('is_authorized_oracle', [
            { type: 'slice', cell: beginCell().storeAddress(addr).endCell() }
        ]);
        return result.stack.readNumber() !== 0;
    }

    async getOraclePrice(provider: ContractProvider, addr: Address): Promise<{ price: bigint; timestamp: bigint }> {
        const result = await provider.get('get_oracle_price', [
            { type: 'slice', cell: beginCell().storeAddress(addr).endCell() }
        ]);
        return {
            price: result.stack.readBigNumber(),
            timestamp: result.stack.readBigNumber(),
        };
    }

    async getActiveOracleCount(provider: ContractProvider): Promise<number> {
        const result = await provider.get('get_active_oracle_count', []);
        return result.stack.readNumber();
    }

    async getOracleStatus(provider: ContractProvider): Promise<{
        consensusPrice: bigint;
        lastUpdate: bigint;
        activeOracles: number;
        isValid: boolean;
    }> {
        const result = await provider.get('get_oracle_status', []);
        return {
            consensusPrice: result.stack.readBigNumber(),
            lastUpdate: result.stack.readBigNumber(),
            activeOracles: result.stack.readNumber(),
            isValid: result.stack.readNumber() !== 0,
        };
    }
}
