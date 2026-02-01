# LND Proto Files

This directory should contain the LND gRPC proto files.

## Download Proto Files

Download the required proto files from the LND repository:

```bash
# Create the directory
mkdir -p proto

# Download lightning.proto
curl -o proto/lightning.proto https://raw.githubusercontent.com/lightningnetwork/lnd/master/lnrpc/lightning.proto

# Download invoices.proto
curl -o proto/invoices.proto https://raw.githubusercontent.com/lightningnetwork/lnd/master/lnrpc/invoicesrpc/invoices.proto

# Download router.proto
curl -o proto/router.proto https://raw.githubusercontent.com/lightningnetwork/lnd/master/lnrpc/routerrpc/router.proto
```

## Alternative: Use @radar/lnrpc

Instead of raw proto files, you can use the `@radar/lnrpc` package which provides a simpler interface:

```bash
npm install @radar/lnrpc
```

Then update `src/lnd/client.ts` to use:

```typescript
import { createLnRpc, LnRpc } from '@radar/lnrpc';

const lnd = await createLnRpc({
  server: 'localhost:10009',
  macaroonPath: '/path/to/admin.macaroon',
  tls: '/path/to/tls.cert',
});
```

## Required Proto Files

1. **lightning.proto** - Core Lightning RPC service
2. **invoices.proto** - Invoice management
3. **router.proto** - Payment routing (sendPaymentV2)
