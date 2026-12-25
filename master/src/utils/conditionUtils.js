/* conditionUtils.js — Predefined status conditions and aura definitions for tokens */

export const CONDITIONS = [
  { id: 'bleeding',    name: 'Sangrando',    color: '#e4573d', icon: 'sangue' },
  { id: 'poisoned',    name: 'Envenenado',   color: '#9bbf74', icon: 'frasco' },
  { id: 'burning',     name: 'Queimando',    color: '#dcb765', icon: 'fogo' },
  { id: 'frozen',      name: 'Congelado',    color: '#7cc2ab', icon: 'gelo' },
  { id: 'stunned',     name: 'Atordoado',    color: '#dcb765', icon: 'estrela' },
  { id: 'blessed',     name: 'Abençoado',    color: '#b98ba6', icon: 'magia' },
  { id: 'invisible',   name: 'Invisível',    color: '#c0b0a6', icon: 'fantasma' },
  { id: 'frightened',  name: 'Amedrontado',  color: '#b98ba6', icon: 'alerta' },
  { id: 'prone',       name: 'Caído',        color: '#c0b0a6', icon: 'abaixo' },
  { id: 'concentrating', name: 'Concentrando', color: '#7cc2ab', icon: 'mente' },
  { id: 'shielded',    name: 'Protegido',    color: '#7cc2ab', icon: 'ficha' },
  { id: 'exhausted',   name: 'Exausto',      color: '#c0b0a6', icon: 'lua' },
]

export const CONDITION_COLORS = Object.fromEntries(
  CONDITIONS.map(c => [c.id, c.color])
)

export const CONDITION_ICONS = Object.fromEntries(
  CONDITIONS.map(c => [c.id, c.icon])
)
