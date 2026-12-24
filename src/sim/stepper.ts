import { TICK_DT } from './constants';

export class FixedStepper {
  private accumulator = 0;

  reset(): void { this.accumulator = 0; }

  advance(frameDt: number, tick: () => boolean): void {
    this.accumulator += Math.min(Math.max(frameDt, 0), 0.1);
    while (this.accumulator + 1e-12 >= TICK_DT) {
      this.accumulator -= TICK_DT;
      if (!tick()) {
        this.reset();
        break;
      }
    }
  }
}
