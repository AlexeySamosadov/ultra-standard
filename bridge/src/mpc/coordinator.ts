import { createHash } from 'crypto';
import { EventEmitter } from 'events';
import axios from 'axios';
import pino from 'pino';
import { MpcParty } from '../config';

const logger = pino({ name: 'mpc-coordinator' });

export interface SignatureRequest {
  type: 'MINT' | 'CONFIRM';
  messageHash: Buffer;
}

export interface SignatureResult {
  signatures: Buffer;
  signersUsed: number[];
  signatureCount: number;
}

export interface PartyResponse {
  partyId: number;
  signature: Buffer;
  publicKey: Buffer;
}

/**
 * MPC Coordinator - Stub Implementation
 *
 * This is a placeholder for the actual MPC signature coordination.
 * In production, this would:
 * 1. Connect to distributed MPC signer nodes
 * 2. Coordinate threshold signature generation (t-of-n)
 * 3. Handle HSM integration for key material protection
 *
 * For development/testing, this generates mock signatures.
 * Replace with actual MPC library integration (e.g., tss-lib, Fireblocks SDK)
 */
export class MpcCoordinator extends EventEmitter {
  private parties: MpcParty[];
  private threshold: number;
  private timeout: number;
  private isProduction: boolean;

  constructor(parties: MpcParty[], threshold: number, timeout: number = 30000) {
    super();
    this.parties = parties;
    this.threshold = threshold;
    this.timeout = timeout;
    this.isProduction = process.env.NODE_ENV === 'production';

    logger.info(
      {
        parties: parties.length,
        threshold,
        isProduction: this.isProduction,
      },
      'MPC Coordinator initialized'
    );
  }

  async requestSignatures(request: SignatureRequest): Promise<SignatureResult> {
    logger.info(
      {
        type: request.type,
        messageHash: request.messageHash.toString('hex'),
      },
      'Requesting MPC signatures'
    );

    if (this.isProduction) {
      return this.requestProductionSignatures(request);
    } else {
      return this.requestMockSignatures(request);
    }
  }

  /**
   * Production MPC signature request
   * Sends signing requests to all MPC parties in parallel
   */
  private async requestProductionSignatures(
    request: SignatureRequest
  ): Promise<SignatureResult> {
    const responses = await Promise.allSettled(
      this.parties.map((party) => this.requestFromParty(party, request.messageHash))
    );

    const signatures: PartyResponse[] = [];

    for (let i = 0; i < responses.length; i++) {
      const response = responses[i];
      if (response.status === 'fulfilled' && response.value) {
        signatures.push(response.value);
      } else if (response.status === 'rejected') {
        logger.warn(
          { partyId: this.parties[i].id, error: response.reason },
          'Party signing failed'
        );
      }
    }

    // Check threshold
    if (signatures.length < this.threshold) {
      const error = `Insufficient signatures: got ${signatures.length}, need ${this.threshold}`;
      logger.error({ received: signatures.length, threshold: this.threshold }, error);
      throw new Error(error);
    }

    // Take first threshold signatures
    const usedSignatures = signatures.slice(0, this.threshold);

    // Encode for contract
    const encoded = this.encodeSignatures(usedSignatures);

    logger.info(
      {
        signaturesCollected: signatures.length,
        signaturesUsed: this.threshold,
        signers: usedSignatures.map((s) => s.partyId),
      },
      'MPC signatures collected'
    );

    return {
      signatures: encoded,
      signersUsed: usedSignatures.map((s) => s.partyId),
      signatureCount: usedSignatures.length,
    };
  }

  /**
   * Request signature from a single MPC party
   */
  private async requestFromParty(
    party: MpcParty,
    messageHash: Buffer
  ): Promise<PartyResponse | null> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const response = await axios.post(
        `${party.endpoint}/sign`,
        {
          messageHash: messageHash.toString('hex'),
        },
        {
          timeout: this.timeout,
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );

      clearTimeout(timeoutId);

      if (response.status !== 200 || !response.data.signature) {
        throw new Error(`Invalid response from party ${party.id}`);
      }

      return {
        partyId: party.id,
        signature: Buffer.from(response.data.signature, 'hex'),
        publicKey: Buffer.from(party.publicKey, 'hex'),
      };
    } catch (err) {
      logger.warn(
        { partyId: party.id, error: err instanceof Error ? err.message : err },
        'Failed to get signature from party'
      );
      return null;
    }
  }

  /**
   * Mock signatures for development/testing
   * DO NOT USE IN PRODUCTION
   */
  private async requestMockSignatures(request: SignatureRequest): Promise<SignatureResult> {
    logger.warn('Using MOCK signatures - NOT FOR PRODUCTION');

    // Simulate some latency
    await this.sleep(100);

    const mockSignatures: PartyResponse[] = [];

    for (let i = 0; i < this.threshold; i++) {
      const party = this.parties[i];
      if (!party) continue;

      // Generate deterministic mock signature from message hash and party ID
      const sigInput = Buffer.concat([
        request.messageHash,
        Buffer.from([party.id]),
      ]);

      // Create mock 64-byte Ed25519-like signature
      const sig1 = createHash('sha256').update(sigInput).digest();
      const sig2 = createHash('sha256')
        .update(Buffer.concat([sig1, Buffer.from('part2')]))
        .digest();
      const mockSignature = Buffer.concat([sig1, sig2]);

      mockSignatures.push({
        partyId: party.id,
        signature: mockSignature,
        publicKey: Buffer.from(party.publicKey.padEnd(64, '0'), 'hex'),
      });
    }

    const encoded = this.encodeSignatures(mockSignatures);

    return {
      signatures: encoded,
      signersUsed: mockSignatures.map((s) => s.partyId),
      signatureCount: mockSignatures.length,
    };
  }

  /**
   * Encode signatures for smart contract consumption
   * Format: count:1 | [pubkey:32 | signature:64]...
   */
  private encodeSignatures(signatures: PartyResponse[]): Buffer {
    const parts: Buffer[] = [Buffer.from([signatures.length])];

    for (const sig of signatures) {
      // Ensure public key is 32 bytes
      const pubkey = sig.publicKey.length === 32
        ? sig.publicKey
        : sig.publicKey.subarray(0, 32);

      // Ensure signature is 64 bytes
      const signature = sig.signature.length === 64
        ? sig.signature
        : sig.signature.subarray(0, 64);

      parts.push(pubkey);    // 32 bytes
      parts.push(signature); // 64 bytes
    }

    return Buffer.concat(parts);
  }

  /**
   * Verify that we can reach enough MPC parties
   */
  async healthCheck(): Promise<{
    healthy: boolean;
    reachable: number;
    required: number;
    parties: { id: number; reachable: boolean }[];
  }> {
    const checks = await Promise.allSettled(
      this.parties.map(async (party) => {
        try {
          const response = await axios.get(`${party.endpoint}/health`, {
            timeout: 5000,
          });
          return { id: party.id, reachable: response.status === 200 };
        } catch {
          return { id: party.id, reachable: false };
        }
      })
    );

    const results = checks.map((check, i) => {
      if (check.status === 'fulfilled') {
        return check.value;
      }
      return { id: this.parties[i].id, reachable: false };
    });

    const reachable = results.filter((r) => r.reachable).length;

    return {
      healthy: reachable >= this.threshold,
      reachable,
      required: this.threshold,
      parties: results,
    };
  }

  getThreshold(): number {
    return this.threshold;
  }

  getPartyCount(): number {
    return this.parties.length;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
