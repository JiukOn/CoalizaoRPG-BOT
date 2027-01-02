import 'dotenv/config';
import {
  ActivityType,
  Client,
  DiscordAPIError,
  Events,
  GatewayIntentBits,
  RESTJSONErrorCodes,
  type Guild,
} from 'discord.js';
import { COMANDOS } from './bot/comandos/index.ts';
import { esperarDiscord } from './bot/conexao.ts';
import { registrarComandos } from './bot/registro.ts';
import { painelDaMesa } from './bot/iniciativaDaMesa.ts';
import { desenhoDaSessao } from './bot/sessaoDaMesa.ts';
import { atenderMesa, nomesDoCatalogo } from './bot/comandosDaMesa.ts';
import { papel } from './bot/comando.ts';
import { entrarPelaMesa } from './bot/login.ts';
import { criarRoteador } from './bot/roteador.ts';
import type { Papel } from './bot/permissoes.ts';
import { criarServicos, planilhaDoServidor, type Servicos } from './bot/servicos.ts';
import { CopiasDaCampanha } from './vtt/copias.ts';
import { LigacoesVtt } from './vtt/ligacoes.ts';
import { carregarEnv } from './config/env.ts';
import { carregarCatalogo } from './core/catalogo.ts';
import { criarLog } from './core/log.ts';
import { Cofre, lerChaveMestra } from './oraculo/cofre.ts';
import { carregarConhecimento } from './oraculo/conhecimento.ts';
import { Oraculo } from './oraculo/index.ts';
import { fazerBackup, pastaDasCampanhas, pastaDeBackup } from './storage/backup.ts';
import { abrirArmazenamento } from './storage/index.ts';

const env = carregarEnv();
const log = criarLog(env.LOG_LEVEL);
const dados = abrirArmazenamento(env.DATABASE_FILE);
const catalogo = carregarCatalogo();
const base = carregarConhecimento(
  env.CONHECIMENTO_MESTRE_DIR ? { pastaMestre: env.CONHECIMENTO_MESTRE_DIR } : {},
);
const oraculo = new Oraculo({
  base,
  catalogo,
  dados,
  cofre: env.ORACULO_CHAVE_MESTRA
    ? new Cofre(dados.db, lerChaveMestra(env.ORACULO_CHAVE_MESTRA))
    : null,
});
if (!base.trechos.some((t) => t.acesso === 'mestre')) {
  log.warn(
    'nenhum conteúdo do mestre encontrado: o Oráculo responde ao mestre só com o conteúdo público',
  );
}
if (!oraculo.disponivel) log.warn('ORACULO_CHAVE_MESTRA não definida: o Oráculo fica desligado');
{
  // Chaves do modelo antigo (uma por servidor, usada por todos) viram chaves de quem as cadastrou.
  const conversao = oraculo.converterChavesDeServidores();
  if (conversao.convertidas + conversao.descartadas > 0) {
    log.info('chaves de IA dos servidores viraram chaves pessoais', conversao);
  }
}
if (env.DISCORD_GUILD_ID === undefined) {
  log.warn(
    'DISCORD_GUILD_ID não definido: nenhum servidor usa a planilha do .env nem o conteúdo do mestre',
  );
}
if (env.NODE_ENV === 'production' && env.ALLOWED_GUILD_IDS.length === 0) {
  log.warn('ALLOWED_GUILD_IDS vazio: o bot aceita qualquer servidor que o adicionar');
}
async function papelNoServidor(guildId: string, usuarioId: string): Promise<Papel> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return 'nenhum';
  try {
    const member = await guild.members.fetch({ user: usuarioId, force: true });
    return papel({ member, guildId }, servicos);
  } catch (erro) {
    if (erro instanceof DiscordAPIError && erro.code === RESTJSONErrorCodes.UnknownMember) {
      return 'nenhum';
    }
    throw erro;
  }
}

const copias = new CopiasDaCampanha(pastaDasCampanhas(env.DATABASE_FILE));
const mesasVtt = new LigacoesVtt({
  mesas: dados.mesas,
  log,
  fichas: {
    pares: dados.fichasVtt,
    auditoria: dados.auditoria,
    repositorio: (guildId) => servicos.fichas(guildId),
  },
  sessao: { sessoes: dados.sessoes, desenho: desenhoDaSessao },
  copias: { copias },
  nomes: nomesDoCatalogo(catalogo),
  atender: (mesa, m) => atender(mesa, m),
  entrar: (mesa, m) => entrarPelaMesa(servicos, mesa, m),
  desenhar: (mesa, combate, o) => painelDaMesa(mesa, combate, dados.mesas, o),
});
const servicos: Servicos = criarServicos({ env, log, catalogo, dados, oraculo, mesasVtt, copias });
const atender = atenderMesa(servicos, papelNoServidor);
const roteador = criarRoteador(COMANDOS, servicos);

const client = new Client({
  // Só o necessário: slash commands não precisam ler mensagens.
  intents: [GatewayIntentBits.Guilds],
  // Nenhuma resposta do bot menciona ninguém, mesmo que o texto tenha @everyone.
  allowedMentions: { parse: [], repliedUser: false },
});

const permitidos = new Set(env.ALLOWED_GUILD_IDS);

async function conferirServidor(guild: Guild): Promise<void> {
  if (permitidos.size === 0 || permitidos.has(guild.id)) return;
  log.warn('saindo de servidor não autorizado', { guild: guild.id });
  await guild.leave().catch((erro: unknown) => {
    log.error('não consegui sair do servidor', { guild: guild.id, erro });
  });
}

async function aquecerPlanilhas(guildIds: readonly string[]): Promise<void> {
  for (const id of guildIds) {
    const planilha = planilhaDoServidor(id, dados.servidores.obter(id)?.planilhaId, env);
    if (!planilha) continue;
    try {
      await servicos.fichasDaPlanilha(planilha).aquecer();
    } catch (erro) {
      log.warn('não consegui ler a planilha na partida', { guild: id, erro });
    }
  }
}

client.once(Events.ClientReady, (c) => {
  void (async () => {
    log.info('bot online', { usuario: c.user.tag, servidores: c.guilds.cache.size });
    c.user.setActivity('/ajuda', { type: ActivityType.Listening });
    try {
      const total = await registrarComandos(
        c.rest,
        env.DISCORD_APPLICATION_ID,
        env.DISCORD_GUILD_ID,
      );
      log.info('comandos registrados', { total });
    } catch (erro) {
      log.error('não consegui registrar os comandos', { erro });
    }
    for (const guild of c.guilds.cache.values()) await conferirServidor(guild);
    mesasVtt.iniciar((guildId) => c.guilds.cache.has(guildId));
    await aquecerPlanilhas(c.guilds.cache.map((g) => g.id));
  })();
});
client.on(Events.GuildCreate, (guild) => {
  log.info('entrei num servidor', { guild: guild.id });
  void conferirServidor(guild);
});
client.on(Events.GuildDelete, (guild) => {
  // Os dados ficam guardados: o bot pode ter sido removido por engano.
  log.info('saí de um servidor', { guild: guild.id });
});
client.on(Events.InteractionCreate, (i) => {
  void roteador.tratar(i);
});
client.on(Events.Error, (erro) => {
  log.error('erro do cliente Discord', { erro });
});

function copiarBanco(): void {
  if (env.DATABASE_FILE === ':memory:') return;
  try {
    const copia = fazerBackup(dados.db, pastaDeBackup(env.DATABASE_FILE));
    if (copia) log.info('backup do banco feito', { arquivo: copia });
  } catch (erro) {
    log.error('falha no backup do banco', { erro });
  }
}

// Limpeza periódica de memória vencida, iniciativas abandonadas e limites de uso.
const faxina = setInterval(() => {
  copiarBanco();
  try {
    dados.limpar();
    roteador.limpar();
    oraculo.limpar();
  } catch (erro) {
    log.error('falha na limpeza', { erro });
  }
}, 60 * 60_000);
faxina.unref();

let encerrando = false;
async function encerrar(sinal: string): Promise<void> {
  if (encerrando) return;
  encerrando = true;
  log.info('encerrando', { sinal });
  clearInterval(faxina);
  mesasVtt.parar();
  await client.destroy();
  dados.fechar();
  process.exit(0);
}
process.on('SIGINT', () => void encerrar('SIGINT'));
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('unhandledRejection', (erro) => {
  log.error('promessa rejeitada sem tratamento', { erro });
});

copiarBanco();
if (process.argv.includes('--conferir')) {
  log.info('partida conferida', { comandos: COMANDOS.length });
  await encerrar('--conferir');
}
await esperarDiscord(log);
await client.login(env.DISCORD_TOKEN);
