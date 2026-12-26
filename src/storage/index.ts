import { Acessos, Assumidos } from './acessos.ts';
import { abrirBanco, type Banco } from './banco.ts';
import { FichasVtt } from './fichasVtt.ts';
import { MesasVtt } from './mesasVtt.ts';
import { PreferenciasIa } from './preferenciasIa.ts';
import { Auditoria, Iniciativas, MemoriaOraculo, type OpcoesMemoria } from './registros.ts';
import { Servidores } from './servidores.ts';
import { SessoesVtt } from './sessoesVtt.ts';
import { TestesPedidos } from './testes.ts';
import { Vinculos } from './vinculos.ts';

export interface Armazenamento {
  db: Banco;
  servidores: Servidores;
  vinculos: Vinculos;
  /** Códigos de acesso das fichas e tentativas de login. */
  acessos: Acessos;
  /** Personagem que cada mestre assumiu. */
  assumidos: Assumidos;
  iniciativas: Iniciativas;
  memoria: MemoriaOraculo;
  /** Provedor de IA preferido de cada pessoa. */
  preferenciasIa: PreferenciasIa;
  auditoria: Auditoria;
  testes: TestesPedidos;
  mesas: MesasVtt;
  fichasVtt: FichasVtt;
  sessoes: SessoesVtt;
  /** Apaga dados vencidos; chamado periodicamente pelo bot. */
  limpar(): void;
  fechar(): void;
}

const DIA = 24 * 60 * 60_000;

export function abrirArmazenamento(
  caminho: string,
  opcoes: { memoria?: OpcoesMemoria; agora?: () => number } = {},
): Armazenamento {
  const db = abrirBanco(caminho);
  const agora = opcoes.agora ?? Date.now;
  const iniciativas = new Iniciativas(db, agora);
  const memoria = new MemoriaOraculo(db, opcoes.memoria, agora);
  const auditoria = new Auditoria(db, agora);
  const acessos = new Acessos(db, agora);
  const assumidos = new Assumidos(db, agora);
  const testes = new TestesPedidos(db, agora);
  const mesas = new MesasVtt(db, agora);
  const sessoes = new SessoesVtt(db, agora);
  return {
    db,
    servidores: new Servidores(db, agora),
    vinculos: new Vinculos(db, agora),
    acessos,
    assumidos,
    iniciativas,
    memoria,
    preferenciasIa: new PreferenciasIa(db, agora),
    auditoria,
    testes,
    mesas,
    fichasVtt: new FichasVtt(db, agora),
    sessoes,
    limpar() {
      mesas.limpar(365 * DIA);
      sessoes.limpar(365 * DIA);
      testes.limpar(2 * DIA);
      memoria.limpar();
      iniciativas.limpar(2 * DIA);
      auditoria.limpar(365 * DIA);
      acessos.limpar();
      assumidos.limpar();
    },
    fechar() {
      db.close();
    },
  };
}
