/** Cache em memória com expiração, que também agrupa buscas simultâneas da mesma chave. */
export class CacheTemporario<T> {
  private readonly ttlMs: number;
  private readonly agora: () => number;
  private readonly itens = new Map<string, { expira: number; valor: Promise<T> }>();

  constructor(ttlMs: number, agora: () => number = Date.now) {
    this.ttlMs = ttlMs;
    this.agora = agora;
  }

  /** Devolve o valor guardado ou chama `carregar`. Se `carregar` falhar, nada fica guardado. */
  obter(chave: string, carregar: () => Promise<T>): Promise<T> {
    const item = this.itens.get(chave);
    if (item && item.expira > this.agora()) return item.valor;
    const valor = carregar();
    this.itens.set(chave, { expira: this.agora() + this.ttlMs, valor });
    valor.catch(() => {
      if (this.itens.get(chave)?.valor === valor) this.itens.delete(chave);
    });
    return valor;
  }

  invalidar(chave?: string): void {
    if (chave === undefined) this.itens.clear();
    else this.itens.delete(chave);
  }
}
