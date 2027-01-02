import type { MensagemDoBot, CombateDaMesa, ComandoDaMesa, NomesDoCatalogo, PedidoDeLogin } from '@coalizao/compartilhado/mensagens.ts';
import type { Buscar } from '@coalizao/compartilhado/ligacao.ts';
import type { Log } from '../core/log.ts';
import type { RepositorioFichas } from '../sheets/repositorio.ts';
import type { FichasVtt } from '../storage/fichasVtt.ts';
import type { MesasVtt, MesaVtt } from '../storage/mesasVtt.ts';
import type { SessoesVtt } from '../storage/sessoesVtt.ts';
import type { Auditoria } from '../storage/registros.ts';
import { CopiaDaMesa, type CopiasDaCampanha } from './copias.ts';
import { FichasDaMesa } from './fichas.ts';
import { LigacaoVtt, type Atender, type Entrar } from './ligacao.ts';
import { Mural } from './mural.ts';
import { PainelDeCombate, type Desenhar } from './painel.ts';
import { SessaoDaMesa, type DesenhoDaSessao } from './sessao.ts';

interface OpcoesFichas {
  pares: FichasVtt;
  auditoria: Auditoria;
  repositorio(guildId: string): RepositorioFichas;
  lerMs?: number;
  juntarMs?: number;
}

interface OpcoesSessoes {
  sessoes: SessoesVtt;
  desenho: DesenhoDaSessao;
  fecharMs?: number;
}

interface Opcoes {
  mesas: MesasVtt;
  log: Log;
  buscar?: Buscar;
  conferirMs?: number;
  juntarMs?: number;
  fichas?: OpcoesFichas;
  sessao?: OpcoesSessoes;
  copias?: { copias: CopiasDaCampanha; comecarMs?: number };
  atender?: (mesa: MesaVtt, m: ComandoDaMesa) => ReturnType<Atender>;
  entrar?: (mesa: MesaVtt, m: PedidoDeLogin) => ReturnType<Entrar>;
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
  sessao: SessaoDaMesa | null;
  copia: CopiaDaMesa | null;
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
    const { mesas, fichas: opcoesFichas, sessao: opcoesSessao, copias: opcoesCopias, atender, entrar, desenhar, ...comuns } = this.o;
    const mural = new Mural({ mesa, ...comuns });
    const painel =
      desenhar &&
      new PainelDeCombate({ mesa, ...comuns, desenhar: (...p) => desenhar(mesa, ...p),
        anterior: mesas.painel(mesa.mesa),
        lembrar: (painel) => {
          mesas.lembrarPainel(mesa.mesa, painel);
        },
      });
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
    const sessao =
      opcoesSessao &&
      new SessaoDaMesa({
        ...opcoesSessao,
        ...comuns,
        mesa,
        escrever: (texto) => {
          mural.escrever(texto);
        },
      });
    const copia =
      opcoesCopias &&
      new CopiaDaMesa({
        ...opcoesCopias,
        mesa,
        log: comuns.log,
        pedirSenha: () => ligacao.pedirSenhaDaCopia(),
        contar: (em) => {
          ligacao.enviar({ type: 'bot_copia_guardada', em });
        },
      });
    const ligacao: LigacaoVtt = new LigacaoVtt({
      mesa,
      ...comuns,
      ...(atender ? { atender: (m) => atender(mesa, m) } : {}),
      ...(entrar ? { entrar: (m) => entrar(mesa, m) } : {}),
      aoRolar: (quem, texto) => {
        mesas.registrarRolagem(mesa.mesa, quem, texto);
        mural.escrever(texto);
      },
      aoMudar: (aberta) => {
        fichas?.mudar(aberta);
        sessao?.mudar(aberta);
        copia?.mudar(aberta);
      },
      aoAcontecer: (a) => sessao?.receber(a),
      aoContar: (texto) => sessao?.contarAtual(texto),
      aoReceberFicha: (m) => fichas?.receber(m),
      aoMudarCombate: (combate) => {
        painel?.mudar(combate);
        sessao?.combate(combate);
      },
    });
    this.ativas.set(mesa.mesa, {
      mesa,
      ligacao,
      mural,
      painel: painel ?? null,
      fichas: fichas ?? null,
      sessao: sessao ?? null,
      copia: copia ?? null,
    });
    sessao?.iniciar();
    ligacao.iniciar();
  }

  desligar(mesa: string): void {
    const ativa = this.ativas.get(mesa);
    ativa?.ligacao.parar();
    ativa?.mural.parar();
    ativa?.painel?.parar();
    ativa?.fichas?.parar();
    ativa?.sessao?.parar();
    ativa?.copia?.parar();
    this.ativas.delete(mesa);
  }

  de(mesa: string): LigacaoVtt | undefined {
    return this.ativas.get(mesa)?.ligacao;
  }

  sessaoDe(mesa: string): SessaoDaMesa | null {
    return this.ativas.get(mesa)?.sessao ?? null;
  }

  copiaDe(mesa: string): CopiaDaMesa | null {
    return this.ativas.get(mesa)?.copia ?? null;
  }

  avisar(guildId: string, m: MensagemDoBot): void {
    for (const { mesa, ligacao } of this.ativas.values()) {
      if (mesa.guildId === guildId && ligacao.estado) ligacao.enviar(m);
    }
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
