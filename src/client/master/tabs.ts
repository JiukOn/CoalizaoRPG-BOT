export const TABS = [
  { id: 'mapa', label: 'Mapa', icon: 'mapa' },
  { id: 'personagens', label: 'Personagens', icon: 'pessoa' },
  { id: 'npcs', label: 'NPCs', icon: 'grupo' },
  { id: 'bestiario', label: 'Bestiário', icon: 'bestiario' },
  { id: 'habilidades', label: 'Habilidades', icon: 'magia' },
  { id: 'itens', label: 'Itens', icon: 'mochila' },
  { id: 'campanha', label: 'Campanha', icon: 'campanha' },
  { id: 'dominios', label: 'Domínios', icon: 'castelo' },
  { id: 'metricas', label: 'Métricas', icon: 'metricas' },
  { id: 'servidor', label: 'Servidor', icon: 'servidor' },
] as const

export type TabId = (typeof TABS)[number]['id']

export const getTab = (id: TabId) => TABS.find(tab => tab.id === id) ?? TABS[0]
