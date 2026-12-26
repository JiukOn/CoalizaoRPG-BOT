export const WEATHERS = [
  { id: 'none', label: 'Céu limpo', icon: 'sol' },
  { id: 'rain', label: 'Chuva', icon: 'chuva' },
  { id: 'acid_rain', label: 'Chuva ácida', icon: 'frasco' },
  { id: 'snow', label: 'Neve', icon: 'gelo' },
  { id: 'embers', label: 'Brasas', icon: 'fogo' },
  { id: 'fog', label: 'Neblina', icon: 'neblina' },
]

export interface Biome {
  id: string
  name: string
  icon: string
  weather: string
  description: string
}

export const BIOMES: Biome[] = [
  { id: 'ash_forest', name: 'Floresta de Cinzas', icon: 'terra', weather: 'embers', description: 'Atmosfera carregada de cinzas vulcânicas e brasas. Visão máxima limitada a 8 m (5 quadrados) e dano de fogo ampliado.' },
  { id: 'deep_purple_forest', name: 'Floresta Roxa Profunda', icon: 'vazio', weather: 'acid_rain', description: 'Miasma tóxico e chuva ácida constante. Criaturas devem resistir a efeitos de envenenamento e corrosão.' },
  { id: 'desert', name: 'Deserto Tórrido da Coalizão', icon: 'sol', weather: 'none', description: 'Calor escaldante e dunas instáveis. Movimentação rápida consome 1 ponto adicional de Energia (ENR).' },
  { id: 'blue_stone_forest', name: 'Floresta das Pedras Azuis', icon: 'caixa', weather: 'fog', description: 'Cristais azulados que ressoam com energia pura. Habilidades mágicas e de energia recebem +1 de dano.' },
]
