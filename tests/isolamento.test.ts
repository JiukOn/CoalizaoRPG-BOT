import { describe, expect, it } from 'vitest';
import { CRIACOES_POR_DIA, motivoCriacaoBloqueada } from '../src/bot/comandos/ficha.ts';
import { estaNaIniciativa } from '../src/bot/comandos/iniciativa.ts';
import { acessoOraculo } from '../src/bot/comandos/oraculo.ts';
import { ehServidorPrincipal, motivoPlanilhaRecusada } from '../src/bot/servicos.ts';
import { abrirArmazenamento } from '../src/storage/index.ts';

const env = { DISCORD_GUILD_ID: '10', GOOGLE_SHEET_ID: 'planilha-do-grupo' };

describe('servidor principal', () => {
  it('é só o DISCORD_GUILD_ID, e nenhum quando ele falta', () => {
    expect(ehServidorPrincipal('10', env)).toBe(true);
    expect(ehServidorPrincipal('20', env)).toBe(false);
    expect(ehServidorPrincipal('10', {})).toBe(false);
  });
});

describe('conteúdo do mestre no Oráculo', () => {
  it('só o mestre do servidor principal recebe, e não com personagem assumido', () => {
    expect(acessoOraculo('mestre', false, true)).toBe('mestre');
    expect(acessoOraculo('mestre', false, false)).toBe('publico');
    expect(acessoOraculo('mestre', true, true)).toBe('publico');
    expect(acessoOraculo('jogador', false, true)).toBe('publico');
  });
});

describe('dono da planilha', () => {
  it('a planilha do .env só pode ser configurada no servidor principal', () => {
    expect(motivoPlanilhaRecusada('20', 'planilha-do-grupo', env, false)).not.toBeNull();
    expect(motivoPlanilhaRecusada('10', 'planilha-do-grupo', env, false)).toBeNull();
    expect(motivoPlanilhaRecusada('20', 'outra', env, false)).toBeNull();
  });

  it('uma planilha fica com um servidor só', () => {
    const d = abrirArmazenamento(':memory:');
    d.servidores.alterar('20', { planilhaId: 'mesa-a' });
    expect(d.servidores.planilhaEmUsoPorOutro('mesa-a', '20')).toBe(false);
    expect(d.servidores.planilhaEmUsoPorOutro('mesa-a', '30')).toBe(true);
    expect(d.servidores.planilhaEmUsoPorOutro('mesa-b', '30')).toBe(false);
    expect(motivoPlanilhaRecusada('30', 'mesa-a', env, true)).not.toBeNull();
    d.fechar();
  });
});

describe('/iniciativa entrar', () => {
  it('reconhece quem já entrou, sem diferenciar acento e caixa', () => {
    const estado = { participantes: [{ nome: 'Raví', bonus: 2, rolagem: 10, resultado: 12 }] };
    expect(estaNaIniciativa(estado, 'ravi')).toBe(true);
    expect(estaNaIniciativa(estado, 'Lobo')).toBe(false);
  });
});

describe('/ficha criar', () => {
  const livre = { temPedidoPendente: false, criandoAgora: false, criadasNaJanela: 0 };

  it('libera quem não tem pedido nem criação recente', () => {
    expect(motivoCriacaoBloqueada(livre)).toBeNull();
  });

  it('bloqueia pedido pendente, criação em curso e excesso no dia', () => {
    expect(motivoCriacaoBloqueada({ ...livre, temPedidoPendente: true })).not.toBeNull();
    expect(motivoCriacaoBloqueada({ ...livre, criandoAgora: true })).not.toBeNull();
    expect(motivoCriacaoBloqueada({ ...livre, criadasNaJanela: CRIACOES_POR_DIA })).not.toBeNull();
    expect(motivoCriacaoBloqueada({ ...livre, criadasNaJanela: CRIACOES_POR_DIA - 1 })).toBeNull();
  });

  it('a auditoria conta as criações dentro da janela, mesmo depois de sair do pedido', () => {
    let agora = 1_000_000;
    const d = abrirArmazenamento(':memory:', { agora: () => agora });
    const DIA = 24 * 60 * 60_000;
    d.auditoria.registrar({ guildId: 'g', usuarioId: 'u', acao: 'ficha.criar', alvo: 'A' });
    d.auditoria.registrar({ guildId: 'g', usuarioId: 'u', acao: 'ficha.editar', alvo: 'A' });
    d.auditoria.registrar({ guildId: 'g', usuarioId: 'outro', acao: 'ficha.criar', alvo: 'B' });
    expect(d.auditoria.contar('g', 'u', 'ficha.criar', DIA)).toBe(1);
    agora += DIA + 1;
    expect(d.auditoria.contar('g', 'u', 'ficha.criar', DIA)).toBe(0);
    d.fechar();
  });
});
