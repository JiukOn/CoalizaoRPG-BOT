import { readFileSync } from 'node:fs';
import type { Env } from '../config/env.ts';
import type { Catalogo } from '../core/catalogo.ts';
import type { Log } from '../core/log.ts';
import type { Oraculo } from '../oraculo/index.ts';
import { ClientePlanilha } from '../sheets/cliente.ts';
import { RepositorioFichas } from '../sheets/repositorio.ts';
import type { Armazenamento } from '../storage/index.ts';
import { ErroUsuario } from './erros.ts';

/** Tudo de que os comandos precisam, criado uma vez na inicialização. */
export interface Servicos {
  env: Env;
  log: Log;
  catalogo: Catalogo;
  dados: Armazenamento;
  oraculo: Oraculo;
  /** E-mail da conta de serviço, para dizer com quem compartilhar a planilha. */
  emailContaServico: string;
  /** Fichas da planilha configurada para o servidor. */
  fichas(guildId: string): RepositorioFichas;
  /** Fichas de uma planilha específica (usado para testar uma planilha nova). */
  fichasDaPlanilha(planilhaId: string): RepositorioFichas;
}

/** Aceita o ID puro ou o link completo da planilha. */
export function extrairPlanilhaId(texto: string): string | null {
  const t = texto.trim();
  const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(t);
  if (m?.[1]) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(t) ? t : null;
}

/**
 * Planilha usada por um servidor: a configurada por `/configurar planilha` ou, só no servidor
 * principal (DISCORD_GUILD_ID), a do .env. Outros servidores nunca leem a planilha do grupo.
 */
export function planilhaDoServidor(
  guildId: string,
  configurada: string | null | undefined,
  env: Pick<Env, 'DISCORD_GUILD_ID' | 'GOOGLE_SHEET_ID'>,
): string | null {
  if (configurada) return configurada;
  if (env.DISCORD_GUILD_ID === undefined || env.DISCORD_GUILD_ID === guildId) {
    return env.GOOGLE_SHEET_ID;
  }
  return null;
}

export function criarServicos(base: {
  env: Env;
  log: Log;
  catalogo: Catalogo;
  dados: Armazenamento;
  oraculo: Oraculo;
}): Servicos {
  const { env, dados } = base;
  const credenciais = JSON.parse(readFileSync(env.GOOGLE_CREDENTIALS_FILE, 'utf8')) as {
    client_email?: string;
  };
  const repositorios = new Map<string, RepositorioFichas>();
  const fichasDaPlanilha = (planilhaId: string) => {
    let repo = repositorios.get(planilhaId);
    if (!repo) {
      repo = new RepositorioFichas(
        new ClientePlanilha({ planilhaId, arquivoCredenciais: env.GOOGLE_CREDENTIALS_FILE }),
      );
      repositorios.set(planilhaId, repo);
    }
    return repo;
  };
  return {
    ...base,
    emailContaServico: credenciais.client_email ?? '(conta de serviço)',
    fichasDaPlanilha,
    fichas(guildId) {
      const id = planilhaDoServidor(guildId, dados.servidores.obter(guildId)?.planilhaId, env);
      if (!id) {
        throw new ErroUsuario(
          'Este servidor ainda não tem planilha de fichas. Um administrador pode usar `/configurar planilha`.',
        );
      }
      return fichasDaPlanilha(id);
    },
  };
}
