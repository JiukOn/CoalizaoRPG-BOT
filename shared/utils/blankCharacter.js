export function createBlankCharacter(campaignId) {
  return {
    campaignId,
    name: '',
    surname: '',
    age: 18,
    // Dual species (v4.0)
    speciesPrimary: '',
    speciesSecondary: '',
    // Legacy single-species field (kept for backwards compat)
    species: '',
    appearance: '',
    backstory: '',
    catchphrase: '',
    // Tendencies: predefined skills that grant advantage (Botânica, Estratégia…)
    tendencies: [],
    // Alignments: freeform text list (Leal ao Rei, Protetor de Crianças…)
    alignments: [],
    personality: '',
    classId: '',
    level: 1,
    xp: 0,
    xpMax: 20,
    aura: '',
    // Starting abilities
    skill1Id: '',  // auto-assigned legacy ability of chosen class
    skill2Id: '',  // player-selectable second ability
    // Base attributes (before multiplier)
    attributes: {
      vit: 0, dex: 0, crm: 0, frc: 0,
      int: 0, res: 0, pre: 0, enr: 0,
    },
    // Class multipliers
    multipliers: {
      vit: 1, dex: 1, crm: 1, frc: 1,
      int: 1, res: 1, pre: 1, enr: 1,
    },
    // Temporary modifiers (from effects, items, etc.)
    tempModifiers: {
      vit: 0, dex: 0, crm: 0, frc: 0,
      int: 0, res: 0, pre: 0, enr: 0,
    },
    equipment: {},
    inventory: [],
    abilities: [],
    effects: [],
    ouris: 0,
    stylePoint: false,
    creativityPoint: false,
    tokenImage: null,
    tokenColor: '#b98ba6',
    tokenIcon: 'user',
    notes: '',
    evolution: null, // 'ascendente' | 'transcendente' | 'descendente'
  }
}
