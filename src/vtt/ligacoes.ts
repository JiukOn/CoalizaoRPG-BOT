import type { CombateDaMesa, ComandoDaMesa, NomesDoCatalogo } from '@coalizao/compartilhado/mensagens.ts';
import type { Buscar } from '@coalizao/compartilhado/ligacao.ts';
import type { Log } from '../core/log.ts';
import type { RepositorioFichas } from '../sheets/repositorio.ts';
import type { FichasVtt } from '../storage/fichasVtt.ts';
import type { MesasVtt, MesaVtt } from '../storage/mesasVtt.ts';
import type { Auditoria } from '../storage/registros.ts';
import { FichasDaMesa } from './fichas.ts';
import { LigacaoVtt, type Atender } from './ligacao.ts';
import { Mural } from './mural.ts';
import { PainelDeCombate, type Desenhar } from './painel.ts';

interface OpcoesFichas {
  pares: FichasVtt;
  auditoria: Auditoria;
  repositorio(guildId: string): RepositorioFichas;
  lerMs?: number;
  juntarMs?: number;
}

interface Opcoes {
  mesas: MesasVtt;
  log: Log;
  buscar?: Buscar;
  conferirMs?: number;
  juntarMs?: number;
  fichas?: OpcoesFichas;
  atender?: (mesa: MesaVtt, m: ComandoDaMesa) => ReturnType<Atender>;
  nomes?: NomesDoCatalogo;
  desenhar?: (mesa: MesaVtt, ...p: Parameters<Desenhar>) => ReturnType<Desenhar>;
  enderecoValido?: (endereco: string) => boolean;
}

interface Ativa {
  mesa: MesaVtt;
  ligacao: LigacaoVtt;
  mural: Mural;
  painel: PainelDeCombate | null;
  fichas: FichasDaMesa | null;
}

export interface MesaDoCanal {
  mesa: MesaVtt;
  ligacao: LigacaoVtt;
  combate: CombateDaMesa | null;
}

export class LigacoesVtt {
  private readonly o: Opcoes;
  private readonly ativas = new Map<string, Ativa>();

  constructor(opcoes: Opcoes) {
    this.o = opcoes;
  }

  iniciar(noServidor: (guildId: string) => boolean = () => true): void {
    for (const mesa of this.o.mesas.todas()) if (noServidor(mesa.guildId)) this.ligar(mesa);
  }

  ligar(mesa: MesaVtt): void {
    this.desligar(mesa.mesa);
    const { mesas, fichas: opcoesFichas, atender, desenhar, ...comuns } = this.o;
    const mural = new Mural({ mesa, ...comuns });
    const painel =
      desenhar &&
      new PainelDeCombate({ mesa, ...comuns, desenhar: (...p) => desenhar(mesa, ...p) });
    const fichas =
      opcoesFichas &&
      new FichasDaMesa({
        ...opcoesFichas,
        mesa,
        log: comuns.log,
        repositorio: () => opcoesFichas.repositorio(mesa.guildId),
        enviar: (m) => {
          ligacao.enviar(m);
        },
      });
    const ligacao: LigacaoVtt = new LigacaoVtt({
      mesa,
      ...comuns,
      ...(atender ? { atender: (m) => atender(mesa, m) } : {}),
      aoRolar: (quem, texto) => {
        mesas.registrarRolagem(mesa.mesa, quem, texto);
        mural.escrever(texto);
      },
      aoMudar: (aberta) => fichas?.mudar(aberta),
      aoReceberFicha: (m) => fichas?.receber(m),
      aoMudarCombate: (combate) => painel?.mudar(combate),
    });
    this.ativas.set(mesa.mesa, {
      mesa,
      ligacao,
      mural,
      painel: painel ?? null,
      fichas: fichas ?? null,
    });
    ligacao.iniciar();
  }

  desligar(mesa: string): void {
    const ativa = this.ativas.get(mesa);
    ativa?.ligacao.parar();
    ativa?.mural.parar();
    ativa?.painel?.parar();
    ativa?.fichas?.parar();
    this.ativas.delete(mesa);
  }

  de(mesa: string): LigacaoVtt | undefined {
    return this.ativas.get(mesa)?.ligacao;
  }

  doCanal(guildId: string, canalId: string): MesaDoCanal | undefined {
    const abertas = [...this.ativas.values()].flatMap(({ mesa, ligacao }) =>
      mesa.guildId === guildId &&
      mesa.canalId === canalId &&
      ligacao.estado?.mestre &&
      ligacao.combate !== undefined
        ? [{ mesa, ligacao, combate: ligacao.combate }]
        : [],
    );
    return abertas.find((m) => m.combate) ?? abertas[0];
  }

  parar(): void {
    for (const mesa of [...this.ativas.keys()]) this.desligar(mesa);
  }
}
