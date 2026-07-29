export interface DisposableAsset {
  dispose?: () => void;
}

interface AssetEntry<T extends DisposableAsset> {
  asset: T;
  references: number;
}

export class AssetRegistry<T extends DisposableAsset = DisposableAsset> {
  private readonly entries = new Map<string, AssetEntry<T>>();

  acquire(key: string, factory: () => T): T {
    const current = this.entries.get(key);
    if (current) {
      current.references += 1;
      return current.asset;
    }
    const asset = factory();
    this.entries.set(key, { asset, references: 1 });
    return asset;
  }

  release(key: string) {
    const current = this.entries.get(key);
    if (!current) return false;
    current.references -= 1;
    if (current.references > 0) return false;
    current.asset.dispose?.();
    this.entries.delete(key);
    return true;
  }

  references(key: string) {
    return this.entries.get(key)?.references ?? 0;
  }

  dispose() {
    for (const entry of this.entries.values()) entry.asset.dispose?.();
    this.entries.clear();
  }
}
