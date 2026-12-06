export class RequestLock {
  private sequence = 0;
  private active: number | null = null;

  begin(): number | null {
    if (this.active !== null) return null;
    const request = ++this.sequence;
    this.active = request;
    return request;
  }

  isCurrent(request: number): boolean {
    return this.sequence === request && this.active === request;
  }

  release(request: number): boolean {
    if (!this.isCurrent(request)) return false;
    this.active = null;
    return true;
  }

  invalidate(): void {
    this.sequence += 1;
    this.active = null;
  }
}
