import type { CurrentPosition, CurrentPositionProvider } from '@/application/position';

export class FakeCurrentPositionProvider implements CurrentPositionProvider {
  constructor(public value: CurrentPosition | null = null) {}

  async current(): Promise<CurrentPosition | null> {
    return this.value;
  }
}
