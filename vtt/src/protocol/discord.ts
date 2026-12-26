export interface DiscordStatus {
  isPaired: boolean
  isBotHere: boolean
  opensInternet: boolean
  name?: string
  problem?: string
}

export interface BotAnswer {
  type: 'bot_resposta'
  titulo: string
  texto: string
  rodape?: string
  quem: string
  todos: boolean
}
