import type { Buscar } from '@coalizao/compartilhado/ligacao.ts';
import type { Log } from '../core/log.ts';
import type { MesasVtt, MesaVtt } from '../storage/mesasVtt.ts';
import { LigacaoVtt } from './ligacao.ts';
import { Mural } from './mural.ts';

interface Opcoes {
  mesas: MesasVtt;
  log: Log;
  buscar?: Buscar;
  conferirMs?: number;
  juntarMs?: number;
  enderecoValido?: (endereco: string) => boolean;
}

export class LigacoesVtt {
  private readonly o: Opcoes;
  private readonly ativas = new Map<string, { ligacao: LigacaoVtt; mural: Mural }>();

  constructor(opcoes: Opcoes) {
    this.o = opcoes;
  }

  iniciar(noServidor: (guildId: string) => boolean = () => true): void {
    for (const mesa of this.o.mesas.todas()) if (noServidor(mesa.guildId)) this.ligar(mesa);
  }

  ligar(mesa: MesaVtt): void {
    this.desligar(mesa.mesa);
    const { mesas, ...comuns } = this.o;
    const mural = new Mural({ mesa, ...comuns });
    const ligacao = new LigacaoVtt({
      mesa,
      ...comuns,
      aoRolar: (quem, texto) => {
        mesas.registrarRolagem(mesa.mesa, quem, texto);
        mural.escrever(texto);
      },
    });
    this.ativas.set(mesa.mesa, { ligacao, mural });
    ligacao.iniciar();
  }

  desligar(mesa: string): void {
    const ativa = this.ativas.get(mesa);
    ativa?.ligacao.parar();
    ativa?.mural.parar();
    this.ativas.delete(mesa);
  }

  de(mesa: string): LigacaoVtt | undefined {
    return this.ativas.get(mesa)?.ligacao;
  }

  parar(): void {
    for (const mesa of [...this.ativas.keys()]) this.desligar(mesa);
  }
}
