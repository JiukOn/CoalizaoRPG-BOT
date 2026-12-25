/* radioComms.js — Military and clandestine radio frequencies, encrypted comms */

export const RADIO_FREQUENCIES = {
  mil_command: { id: 'mil_command', label: '104.2 MHz — Comando Militar Coalizão', icon: 'sinal', color: '#7cc2ab' },
  renegade:    { id: 'renegade',    label: '88.5 MHz — Frequência Clandestina',     icon: 'sinal', color: '#dcb765' },
  emergency:   { id: 'emergency',   label: '99.0 MHz — Canal de Emergência / Médico', icon: 'alerta', color: '#e4573d' },
}

/**
 * Formats a radio transmission text
 * @param {string} sender
 * @param {string} freqKey
 * @param {string} message
 * @returns {string}
 */
export function formatRadioMessage(sender = 'Operador', freqKey = 'mil_command', message = '') {
  const freq = RADIO_FREQUENCIES[freqKey] || RADIO_FREQUENCIES.mil_command
  return `**[${freq.label}]** *${sender}*: "${(message || '').trim()}"`
}
