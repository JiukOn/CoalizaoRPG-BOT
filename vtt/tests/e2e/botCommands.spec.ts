import { cifrarAviso, textoDoAviso } from '@coalizao/compartilhado/ligacao.ts'
import { expect, test } from '@playwright/test'
import { atenderMesa, nomesDoCatalogo } from '../../../src/bot/comandosDaMesa.ts'
import { entrarPelaMesa } from '../../../src/bot/login.ts'
import { abrirArmazenamento } from '../../../src/storage/index.ts'
import { LigacoesVtt } from '../../../src/vtt/ligacoes.ts'
import { PlanilhaFalsa } from '../../../tests/planilhaFalsa.ts'
import { calado, servicosFalsos } from '../../../tests/servicosFalsos.ts'
import { DISCORD_LINK } from './discordLink.ts'
import { addToTable, goToSection, openMasterTable, signIn } from './table.ts'

const HERO = 'Aurelio Calopsittus'

test('o Oráculo e a ficha respondem no chat da mesa, só para quem deve ver', async ({ page, browser }) => {
  const data = abrirArmazenamento(':memory:')
  const table = { ...DISCORD_LINK, guildId: 'g1', canalId: 'c', criadoPor: 'mestre' }
  data.mesas.guardar(table)
  data.acessos.definirSenha('g1', 'Ravi', 'lua#2027', 'mestre')
  data.vinculos.aprovar('g1', 'ana', HERO, 'mestre')
  data.mesas.registrarEntrada(table.mesa, 'ana', HERO, 'conta')
  const { servicos } = servicosFalsos(data, new PlanilhaFalsa().criar(HERO, { E5: 4321 }).criar('Ravi'), '## Aura\nVem da alma.')
  servicos.oraculo.guardarChave('ana', 'google', { chave: 'a' })
  servicos.oraculo.guardarChave('mestre', 'google', { chave: 'm' })
  const notice = textoDoAviso(table.nome, cifrarAviso(table, 'http://localhost:3001'))
  const bot = new LigacoesVtt({
    mesas: data.mesas,
    log: calado,
    buscar: async () => Response.json({ content: notice }),
    conferirMs: 200,
    enderecoValido: () => true,
    nomes: nomesDoCatalogo(servicos.catalogo),
    entrar: (mesa, m) => entrarPelaMesa(servicos, mesa, m),
    atender: atenderMesa(servicos, async (_guild, user) => user === 'mestre' ? 'mestre' : 'jogador'),
  })
  const contexts = [await browser.newContext({ serviceWorkers: 'block' }), await browser.newContext({ serviceWorkers: 'block' })]
  try {
    await openMasterTable(page)
    await addToTable(page, 'Personagens', HERO)
    await addToTable(page, 'Personagens', 'Ravi')
    bot.iniciar()
    await expect.poll(() => bot.de(table.mesa)?.estado?.mestre).toBe(true)
    const { codigo } = bot.de(table.mesa)!.estado!
    const ticket = await bot.de(table.mesa)!.pedirBilhete(HERO, 'conta')

    const [ana, other] = await Promise.all(contexts.map(context => context.newPage()))
    await ana!.goto(`/player.html?code=${codigo}#entrada=${ticket!.bilhete}`)
    await signIn(other!, codigo, 'ravi', 'lua#2027')
    for (const player of [ana!, other!]) {
      await player.getByRole('navigation', { name: 'Áreas do jogador' }).getByRole('button', { name: 'Conversa' }).click()
    }
    await goToSection(page, 'Mapa')
    await page.getByRole('toolbar', { name: 'Painéis da mesa' }).getByRole('button', { name: /Conversa/ }).click()
    const say = async (target: typeof page, text: string) => {
      await target.getByLabel('Mensagem').fill(text)
      await target.getByRole('button', { name: 'Enviar', exact: true }).click()
    }

    await say(ana!, '/ficha')
    await expect(ana!.getByText('4321')).toBeVisible()
    await say(ana!, '/oraculo Qual é o meu segredo?')
    await expect(ana!.getByText('Qual é o meu segredo?')).toBeVisible()
    await say(page, '/oraculo Quem é o vilão?')
    await expect(page.getByText('Quem é o vilão?')).toBeVisible()
    await say(ana!, '/oraculo todos O que é a aura?')
    for (const reader of [page, ana!, other!]) await expect(reader.getByText('O que é a aura?')).toBeVisible()
    await expect(other!.getByText('4321')).toHaveCount(0)
    await expect(other!.getByText('segredo')).toHaveCount(0)
    await expect(page.getByText('segredo')).toHaveCount(0)
    await expect(ana!.getByText('vilão')).toHaveCount(0)
    await say(other!, '/oraculo Oi?')
    await expect(other!.getByText('/mesa entrar')).toBeVisible()
    await ana!.screenshot({ path: test.info().outputPath('jogador.png') })
    await page.screenshot({ path: test.info().outputPath('mestre.png') })

    await ana!.getByLabel('Mensagem').fill('/hab')
    await ana!.keyboard.press('Enter')
    await expect(ana!.getByLabel('Mensagem')).toHaveValue('/habilidade ')
    await ana!.keyboard.press('ArrowDown')
    await ana!.keyboard.press('ArrowDown')
    await expect(ana!.getByRole('option', { selected: true })).toBeVisible()
    await ana!.screenshot({ path: test.info().outputPath('sugestoes.png') })
    await ana!.keyboard.press('Enter')
    await ana!.keyboard.press('Enter')
    await expect(ana!.getByLabel('Mensagem')).toHaveValue('')
    await expect(ana!.getByText(/^\s*Habilidade (ativa|passiva)/)).toBeVisible()

    await page.getByRole('button', { name: 'Oráculo', exact: true }).click()
    await page.getByLabel('Pergunta ao Oráculo').fill('Onde fica o tesouro?')
    await page.getByRole('button', { name: 'Perguntar' }).click()
    await expect(page.getByRole('region', { name: 'Oráculo' }).getByText('Onde fica o tesouro?')).toBeVisible()
    await expect(ana!.getByText('tesouro')).toHaveCount(0)

    await ana!.reload()
    await say(ana!, '/ficha')
    await expect(ana!.getByText('4321')).toBeVisible()

    bot.parar()
    await expect.poll(async () => {
      await say(other!, '/item espada')
      return other!.getByText('O bot do Discord não está na mesa agora').count()
    }).toBeGreaterThan(0)
  } finally {
    bot.parar()
    for (const context of contexts) await context.close()
    data.fechar()
  }
})
