import { z } from 'zod';

// Master message schemas
export const HostHelloSchema = z.object({
  type: z.literal('host_hello'),
  sessionCode: z.string().optional(),
  masterPassword: z.string().optional(),
  hostToken: z.string().optional(),
});

export const HostAuthSchema = z.object({
  type: z.literal('host_auth'),
  sessionCode: z.string().optional(),
  masterPassword: z.string().optional(),
  hostToken: z.string().optional(),
});

export const GameStateUpdateSchema = z.object({
  type: z.literal('game_state_update'),
  data: z.record(z.any()),
});

export const MapUpdateSchema = z.object({
  type: z.literal('map_update'),
  data: z.record(z.any()),
});

export const EntityUpdateSchema = z.object({
  type: z.literal('entity_update'),
  data: z.object({
    id: z.string().or(z.number()),
    changes: z.record(z.any()),
  }),
});

export const TurnChangeSchema = z.object({
  type: z.literal('turn_change'),
  data: z.object({
    order: z.array(z.any()).optional(),
    round: z.number().nonnegative().optional(),
    currentIndex: z.number().nonnegative().optional(),
    currentEntityName: z.string().optional(),
  }),
});

export const CombatEventSchema = z.object({
  type: z.literal('combat_event'),
  data: z.object({
    summary: z.string(),
    attacker: z.string().optional(),
    defender: z.string().optional(),
  }),
});

export const SessionSnapshotSchema = z.object({
  type: z.literal('session_snapshot'),
  data: z.record(z.any()),
});

export const RosterUpdateSchema = z.object({
  type: z.literal('roster_update'),
  characters: z.array(z.object({
    id: z.string().or(z.number()),
    name: z.string(),
    classId: z.string().optional(),
    level: z.number().optional(),
    avatar: z.string().optional(),
    hasPassword: z.boolean().optional(),
    password: z.string().optional(),
  })),
});

// Player message schemas
export const JoinSchema = z.object({
  type: z.literal('join'),
  campaignCode: z.string().length(6).regex(/^[a-zA-Z0-9]+$/),
  playerName: z.string().min(1).max(50),
  characterId: z.string().or(z.number()).optional(),
  characterPassword: z.string().optional(),
  resumeToken: z.string().optional(),
});

export const AttackRequestSchema = z.object({
  type: z.literal('attack_request'),
  data: z.object({
    targetId: z.string().or(z.number()),
    attackType: z.enum(['melee', 'ranged', 'magic']),
  }),
});

export const ApplyDamageSchema = z.object({
  type: z.literal('apply_damage'),
  data: z.object({
    targetId: z.string().or(z.number()),
    amount: z.number().int().min(1).max(100),
  }),
});

export const NewCodeRequestSchema = z.object({
  type: z.literal('new_code_request'),
});

export const GetCharactersSchema = z.object({
  type: z.literal('get_characters'),
  campaignCode: z.string(),
});

export const DiceRollSchema = z.object({
  type: z.literal('dice_roll'),
  data: z.object({
    playerName: z.string().optional(),
    author: z.string().optional(),
    diceType: z.string(),
    result: z.number(),
    advantage: z.boolean().optional(),
    raw: z.array(z.number()).optional(),
    modifier: z.number().optional(),
    label: z.string().optional(),
  }),
});

export const TokenMoveSchema = z.object({
  type: z.literal('token_move'),
  data: z.object({
    entityId: z.string().or(z.number()).optional(),
    id: z.string().or(z.number()).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    changes: z.record(z.any()).optional(),
  }).refine(
    (d) => (d.entityId != null && d.x != null && d.y != null) || (d.id != null && d.changes != null),
    { message: 'token_move must contain either (entityId, x, y) or (id, changes)' }
  ),
});

export const NotesSaveSchema = z.object({
  type: z.literal('notes_save'),
  notes: z.string(),
});

export const PingSchema = z.object({
  type: z.literal('ping'),
});

export const ResyncRequestSchema = z.object({
  type: z.literal('resync_request'),
  lastVersion: z.number().optional(),
});

export const ChatMessageSchema = z.object({
  type: z.literal('chat_message'),
  sender: z.string().optional(),
  text: z.string().min(1).max(1000).optional(),
  target: z.string().optional(),
  isWhisper: z.boolean().optional(),
  timestamp: z.string().optional(),
  data: z.any().optional(),
}).refine(
  (msg) => (typeof msg.text === 'string' && msg.text.trim().length > 0) || (msg.data && typeof msg.data.text === 'string' && msg.data.text.trim().length > 0),
  { message: 'chat_message must contain text either at root or inside data' }
);

export const MapPingSchema = z.object({
  type: z.literal('map_ping'),
  data: z.object({
    x: z.number(),
    y: z.number(),
    color: z.string().optional(),
    author: z.string().optional(),
  }),
});

export const AmbientChangeSchema = z.object({
  type: z.literal('ambient_change'),
  data: z.object({
    theme: z.string(),
    volume: z.number().optional(),
  }),
});

export const AmbientMusicChangeSchema = z.object({
  type: z.literal('ambient_music_change'),
  mood: z.string().optional(),
  data: z.object({
    mood: z.string(),
  }).optional(),
});

export const HandoutRevealSchema = z.object({
  type: z.literal('handout_reveal'),
  data: z.object({
    id: z.string().or(z.number()).optional(),
    title: z.string(),
    content: z.string(),
    type: z.string().optional(),
    image: z.string().optional(),
    author: z.string().optional(),
  }),
});

export const AwardXpSchema = z.object({
  type: z.literal('award_xp'),
  data: z.object({
    amount: z.number().nonnegative(),
    reason: z.string().optional(),
  }),
});

export const QuestUpdateSchema = z.object({
  type: z.literal('quest_update'),
  quests: z.array(z.any()).optional(),
  data: z.any().optional(),
});

export const NpcDialogueSchema = z.object({
  type: z.literal('npc_dialogue'),
  data: z.object({
    speakerName: z.string(),
    text: z.string(),
    portrait: z.string().optional(),
    avatar: z.string().optional(),
    tone: z.string().optional(),
    subtitle: z.string().optional(),
  }).or(z.record(z.any())),
});

export const SceneRevealSchema = z.object({
  type: z.literal('scene_reveal'),
  data: z.object({
    id: z.string().or(z.number()).optional(),
    title: z.string(),
    subtitle: z.string().optional(),
    description: z.string().optional(),
    imageUrl: z.string(),
  }),
});

export const VoiceSignalSchema = z.object({
  type: z.literal('voice_signal'),
  data: z.object({
    sender: z.string(),
    target: z.string().optional(),
    signal: z.any().optional(),
    isSpeaking: z.boolean().optional(),
  }),
});

export const WeatherChangeSchema = z.object({
  type: z.literal('weather_change'),
  data: z.object({
    weather: z.enum(['none', 'rain', 'acid_rain', 'snow', 'embers', 'fog']),
    intensity: z.number().min(0).max(1).optional(),
  }),
});

export const AwardInspirationSchema = z.object({
  type: z.literal('award_inspiration'),
  data: z.object({
    targetPlayer: z.string(),
    points: z.number().default(1),
    reason: z.string().optional(),
  }),
});

// Discriminated unions
export const masterMessageSchema = z.discriminatedUnion('type', [
  HostHelloSchema,
  HostAuthSchema,
  NewCodeRequestSchema,
  GameStateUpdateSchema,
  MapUpdateSchema,
  EntityUpdateSchema,
  TurnChangeSchema,
  CombatEventSchema,
  SessionSnapshotSchema,
  RosterUpdateSchema,
  ChatMessageSchema,
  MapPingSchema,
  AmbientChangeSchema,
  AmbientMusicChangeSchema,
  HandoutRevealSchema,
  AwardXpSchema,
  QuestUpdateSchema,
  SceneRevealSchema,
  NpcDialogueSchema,
  VoiceSignalSchema,
  WeatherChangeSchema,
  AwardInspirationSchema,
]);

export const playerMessageSchema = z.discriminatedUnion('type', [
  JoinSchema,
  GetCharactersSchema,
  DiceRollSchema,
  TokenMoveSchema,
  AttackRequestSchema,
  ApplyDamageSchema,
  CombatEventSchema,
  NotesSaveSchema,
  PingSchema,
  ResyncRequestSchema,
  ChatMessageSchema,
  MapPingSchema,
  VoiceSignalSchema,
]);

// Validation helpers
export function validateMasterMessage(msg) {
  return masterMessageSchema.safeParse(msg);
}

export function validatePlayerMessage(msg) {
  return playerMessageSchema.safeParse(msg);
}
