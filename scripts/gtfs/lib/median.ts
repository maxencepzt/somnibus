/**
 * Histogramme d'entiers : les durées entre gares prennent peu de valeurs distinctes (minutes rondes),
 * ce qui permet de calculer une médiane exacte sur des millions d'observations en mémoire constante.
 */
export class Histogram {
  private readonly buckets = new Map<number, number>();
  count = 0;

  add(value: number): void {
    this.buckets.set(value, (this.buckets.get(value) ?? 0) + 1);
    this.count += 1;
  }

  /** Médiane exacte ; moyenne des deux valeurs centrales si le nombre d'observations est pair. */
  median(): number | null {
    if (this.count === 0) return null;
    const lowRank = Math.floor((this.count - 1) / 2);
    const highRank = Math.floor(this.count / 2);
    let low: number | null = null;
    let seen = 0;
    for (const value of [...this.buckets.keys()].sort((a, b) => a - b)) {
      seen += this.buckets.get(value) ?? 0;
      if (low === null && seen > lowRank) low = value;
      if (seen > highRank) return ((low ?? value) + value) / 2;
    }
    /* istanbul ignore next -- inatteignable : seen finit par valoir count > highRank */
    return low;
  }
}
