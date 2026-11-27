export type GridSize = 3 | 5;

export class MemoryGame {
  sequence: readonly number[] = [];
  progress = 0;
  record = 0;
  phase: 'showing' | 'input' | 'complete' | 'failed' = 'showing';

  constructor(readonly size: GridSize, private readonly random = Math.random) {
    this.nextRound();
  }

  nextRound() {
    this.sequence = Array.from({ length: Math.max(3, this.record + 1) },
      () => Math.floor(this.random() * this.size ** 2));
    this.progress = 0;
    this.phase = 'showing';
  }

  allowInput() {
    if (this.phase === 'showing') this.phase = 'input';
  }

  press(index: number) {
    if (this.phase !== 'input' || !Number.isInteger(index) || index < 0 || index >= this.size ** 2) return null;
    if (index !== this.sequence[this.progress]) {
      this.phase = 'failed';
      return 'failed';
    }
    this.progress++;
    if (this.progress < this.sequence.length) return 'correct';
    this.record = this.sequence.length;
    this.phase = 'complete';
    return 'complete';
  }
}
