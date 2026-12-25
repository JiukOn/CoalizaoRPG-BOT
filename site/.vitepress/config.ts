import { lerRegras } from '../../scripts/regras.ts';
import { defineConfig } from 'vitepress';

const REPO = 'https://github.com/JiukOn/CoalizaoRPG-BOT';

/**
 * Link de convite do bot. O ID da aplicação vem da variável DISCORD_APPLICATION_ID no build
 * (variável do repositório no GitHub). Sem ela, o botão leva ao guia de instalação.
 * Permissões 0: o bot só responde a slash commands e não precisa de nenhuma permissão de canal.
 */
const appId = process.env.DISCORD_APPLICATION_ID?.trim();
const convite =
  appId && /^\d+$/.test(appId)
    ? `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=0&integration_type=0`
    : '/instalar';

export default defineConfig({
  lang: 'pt-BR',
  title: 'Coalizão',
  description: 'Bot de Discord do RPG de mesa Coalizão: fichas, dados, testes e o Oráculo.',
  base: '/CoalizaoRPG-BOT/',
  cleanUrls: true,
  lastUpdated: true,
  head: [['meta', { name: 'theme-color', content: '#8b5cf6' }]],

  transformPageData(pagina) {
    // O botão "Adicionar ao servidor" da página inicial usa o link calculado acima.
    const acoes = (pagina.frontmatter.hero as { actions?: { link: string }[] } | undefined)
      ?.actions;
    for (const a of acoes ?? []) if (a.link === '#convite') a.link = convite;
  },

  themeConfig: {
    nav: [
      { text: 'Jogador', link: '/jogador' },
      { text: 'Mestre', link: '/mestre' },
      { text: 'Referência', link: '/referencia/comandos' },
      { text: 'Instalar', link: '/instalar' },
    ],
    sidebar: [
      {
        text: 'Guias',
        items: [
          { text: 'Guia do jogador', link: '/jogador' },
          { text: 'Guia do mestre', link: '/mestre' },
          { text: 'Instalar em um servidor', link: '/instalar' },
          { text: 'Oráculo e chaves de IA', link: '/ia' },
        ],
      },
      {
        text: 'Regras do jogo',
        collapsed: true,
        items: lerRegras().map((r) => ({ text: r.titulo, link: `/referencia/regras/${r.slug}` })),
      },
      {
        text: 'Referência',
        items: [
          { text: 'Comandos', link: '/referencia/comandos' },
          { text: 'Opções de criação', link: '/referencia/criacao' },
          { text: 'Habilidades', link: '/referencia/habilidades' },
          { text: 'Itens', link: '/referencia/itens' },
          { text: 'Efeitos', link: '/referencia/efeitos' },
        ],
      },
      {
        text: 'Sobre',
        items: [
          { text: 'Privacidade', link: '/privacidade' },
          { text: 'Termos de uso', link: '/termos' },
        ],
      },
    ],
    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: 'Buscar', buttonAriaLabel: 'Buscar' },
          modal: {
            noResultsText: 'Nada encontrado para',
            resetButtonTitle: 'Limpar',
            footer: { selectText: 'abrir', navigateText: 'navegar', closeText: 'fechar' },
          },
        },
      },
    },
    socialLinks: [{ icon: 'github', link: REPO }],
    editLink: { pattern: `${REPO}/edit/main/site/:path`, text: 'Sugerir mudança nesta página' },
    outline: { label: 'Nesta página', level: [2, 3] },
    docFooter: { prev: 'Anterior', next: 'Próxima' },
    lastUpdated: { text: 'Atualizado em' },
    darkModeSwitchLabel: 'Tema',
    sidebarMenuLabel: 'Menu',
    returnToTopLabel: 'Voltar ao topo',
    footer: {
      message:
        'Projeto de fãs do RPG Coalizão. <a href="/CoalizaoRPG-BOT/privacidade">Privacidade</a> · <a href="/CoalizaoRPG-BOT/termos">Termos</a>',
    },
  },
});
