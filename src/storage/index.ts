import { abrirBanco, type Banco } from './banco.ts';
import { Auditoria, Iniciativas, MemoriaOraculo, type OpcoesMemoria } from './registros.ts';
import { Servidores } from './servidores.ts';
import { Vinculos } from './vinculos.ts';

export interface Armazenamento {
  db: Banco;
  servidores: Servidores;
  vinculos: Vinculos;
  iniciativas: Iniciativas;
  memoria: MemoriaOraculo;
  auditoria: Auditoria;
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
  return {
    db,
    servidores: new Servidores(db, agora),
    vinculos: new Vinculos(db, agora),
    iniciativas,
    memoria,
    auditoria,
    limpar() {
      memoria.limpar();
      iniciativas.limpar(2 * DIA);
      auditoria.limpar(365 * DIA);
    },
    fechar() {
      db.close();
    },
  };
}
