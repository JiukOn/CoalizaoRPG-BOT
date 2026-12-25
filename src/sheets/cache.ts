interface Item<T> {
  criado: number;
  valor: Promise<T>;
  renovando?: boolean;
}

/** Cache em memória com expiração, que também agrupa buscas simultâneas da mesma chave. */
export class CacheTemporario<T> {
  private readonly ttlMs: number;
  private readonly agora: () => number;
  private readonly toleranciaMs: number;
  private readonly itens = new Map<string, Item<T>>();

  constructor(ttlMs: number, agora: () => number = Date.now, toleranciaMs = 0) {
    this.ttlMs = ttlMs;
    this.agora = agora;
    this.toleranciaMs = toleranciaMs;
  }

  /**
   * Devolve o valor guardado ou chama `carregar`. Se `carregar` falhar, nada fica guardado.
   * Um valor vencido há menos que a tolerância ainda é devolvido, e a versão nova é buscada
   * sem fazer ninguém esperar.
   */
  obter(chave: string, carregar: () => Promise<T>): Promise<T> {
    const item = this.itens.get(chave);
    const idade = this.idade(chave);
    if (item && idade < this.ttlMs) return item.valor;
    if (item && idade < this.ttlMs + this.toleranciaMs) {
      this.renovar(chave, item, carregar);
      return item.valor;
    }
    const valor = carregar();
    this.itens.set(chave, { criado: this.agora(), valor });
    valor.catch(() => {
      if (this.itens.get(chave)?.valor === valor) this.itens.delete(chave);
    });
    return valor;
  }

  private renovar(chave: string, item: Item<T>, carregar: () => Promise<T>): void {
    if (item.renovando) return;
    item.renovando = true;
    const criado = this.agora();
    const valor = carregar();
    valor.then(
      () => {
        if (this.itens.get(chave) === item) this.itens.set(chave, { criado, valor });
      },
      () => {
        item.renovando = false;
      },
    );
  }

  idade(chave: string): number {
    const item = this.itens.get(chave);
    return item ? this.agora() - item.criado : Infinity;
  }

  invalidar(chave?: string): void {
    if (chave === undefined) this.itens.clear();
    else this.itens.delete(chave);
  }
}
