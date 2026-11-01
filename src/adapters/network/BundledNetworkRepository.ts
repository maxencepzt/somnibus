import type { TransitNetwork } from '@/domain/network/types';
import { validateNetwork } from '@/domain/network/validate';
import type { NetworkRepository } from '@/domain/ports';

export class InvalidNetworkError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(
      `Réseau embarqué invalide (${problems.length} problème(s)) : ${problems.slice(0, 3).join(' ; ')}`,
    );
    this.name = 'InvalidNetworkError';
  }
}

/** Lit le réseau embarqué dans l'app (assets/data/network.json), le valide une fois et le garde en mémoire. */
export class BundledNetworkRepository implements NetworkRepository {
  private cached: Promise<TransitNetwork> | null = null;

  constructor(
    // require paresseux : le JSON (jusqu'à plusieurs Mo) n'est évalué qu'au premier chargement.
    private readonly loadRaw: () => unknown = () => require('../../../assets/data/network.json'),
  ) {}

  load(): Promise<TransitNetwork> {
    this.cached ??= Promise.resolve().then(() => {
      const result = validateNetwork(this.loadRaw());
      if (!result.ok) throw new InvalidNetworkError(result.error);
      return result.value;
    });
    return this.cached;
  }
}
