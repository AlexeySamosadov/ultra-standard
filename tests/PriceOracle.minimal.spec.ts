import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano } from '@ton/core';
import { PriceOracle } from '../wrappers/PriceOracle';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('PriceOracle Minimal', () => {
    let code: Cell;
    let blockchain: Blockchain;
    let admin: SandboxContract<TreasuryContract>;
    let oracle: SandboxContract<PriceOracle>;

    beforeAll(async () => {
        code = await compile('PriceOracle');
        blockchain = await Blockchain.create();
        admin = await blockchain.treasury('admin');

        oracle = blockchain.openContract(
            PriceOracle.createFromConfig({
                admin: admin.address,
                initialPrice: 6000000n, // $60,000 in cents
            }, code)
        );

        const deployResult = await oracle.sendDeploy(admin.getSender(), toNano('0.1'));
        expect(deployResult.transactions).toHaveTransaction({
            from: admin.address,
            to: oracle.address,
            deploy: true,
            success: true,
        });
    }, 60000);

    it('should return initial price', async () => {
        const price = await oracle.getBtcUsdPrice();
        expect(price).toBe(6000000n);
    });
});
