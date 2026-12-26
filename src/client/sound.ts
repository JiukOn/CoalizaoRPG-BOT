import { sfx } from '@shared/utils/sfxPlayer.js'

export type Sound = 'dice_roll' | 'turn_alert' | 'combat_hit' | 'combat_miss' | 'notification'

export function playSound(name: Sound) {
  sfx.init()
  sfx.play(name)
}
