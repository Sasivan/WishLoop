import { Timestamp } from 'firebase/firestore';
import type { ChatChannel, ChatMessage, DirectChat, LoopNode, Space } from '../types/wishloop';

function minsAgo(mins: number): Timestamp {
  return Timestamp.fromMillis(Date.now() - mins * 60_000);
}

export interface DemoChatState {
  channelsBySpace: Record<string, ChatChannel[]>;
  channelMessages: Record<string, ChatMessage[]>; // key: `${spaceId}::${channelId}`
  directChats: DirectChat[];
  directMessages: Record<string, ChatMessage[]>; // key: chatId
}

export function channelMsgKey(spaceId: string, channelId: string): string {
  return `${spaceId}::${channelId}`;
}

export function createInitialDemoChatState(
  spaces: Record<string, Space>,
  nodesBySpace: Record<string, LoopNode[]>
): DemoChatState {
  const channelsBySpace: Record<string, ChatChannel[]> = {};
  const channelMessages: Record<string, ChatMessage[]> = {};

  Object.values(spaces).forEach((space) => {
    const firstNode = nodesBySpace[space.id]?.[0];
    const generalId = 'general';
    const designId = 'design_review';
    const decisionsId = 'decisions';

    channelsBySpace[space.id] = [
      {
        id: generalId,
        spaceId: space.id,
        name: 'general',
        description: `Space-wide chat, updates, and quick links for ${space.name}.`,
        isDefault: true,
        createdBy: 'demo_maya',
        lastMessageText: 'Dropped the Home canvas layout — let me know what you want pinned.',
        lastMessageAuthor: 'Maya Lin',
        lastMessageAt: minsAgo(8),
        createdAt: minsAgo(2400),
        updatedAt: minsAgo(8),
      },
      {
        id: designId,
        spaceId: space.id,
        name: 'design-review',
        description: 'Visual references, finishes, and layout feedback.',
        isDefault: false,
        createdBy: 'demo_maya',
        lastMessageText: 'Graphite mesh vs upholstered fabric — leaning toward mesh.',
        lastMessageAuthor: 'Liam Patel',
        lastMessageAt: minsAgo(32),
        createdAt: minsAgo(1800),
        updatedAt: minsAgo(32),
      },
      {
        id: decisionsId,
        spaceId: space.id,
        name: 'decisions',
        description: 'Final sign-offs, budgets, and order confirmations.',
        isDefault: false,
        createdBy: 'demo_noah',
        lastMessageText: 'Budget sheet looks good for Q1 rollout.',
        lastMessageAuthor: 'Noah Brooks',
        lastMessageAt: minsAgo(95),
        createdAt: minsAgo(1200),
        updatedAt: minsAgo(95),
      },
    ];

    channelMessages[channelMsgKey(space.id, generalId)] = [
      {
        id: `dmsg_${space.id}_1`,
        spaceId: space.id,
        channelId: generalId,
        authorId: 'demo_maya',
        authorName: 'Maya Lin',
        authorPhoto: '',
        body: `Welcome to #general for ${space.name}. Use this channel for quick back-and-forth before locking decisions on individual Loop threads.`,
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '👍': ['demo_liam', 'demo_noah'], '🎯': ['demo_maya'] },
        pinned: true,
        edited: false,
        createdAt: minsAgo(140),
        updatedAt: minsAgo(140),
      },
      ...(firstNode
        ? [
            {
              id: `dmsg_${space.id}_2`,
              spaceId: space.id,
              channelId: generalId,
              authorId: 'demo_liam',
              authorName: 'Liam Patel',
              authorPhoto: '',
              body: 'Sharing the top item we are comparing right now — worth pinning on Home.',
              messageKind: 'item' as const,
              codeLanguage: '',
              attachmentTitle: firstNode.title,
              attachmentUrl: '',
              attachmentRefId: firstNode.id,
              attachmentRefKind: 'node' as const,
              replyToId: '',
              replyToAuthor: '',
              replyToExcerpt: '',
              reactions: { '🔥': ['demo_maya'] },
              pinned: false,
              edited: false,
              createdAt: minsAgo(54),
              updatedAt: minsAgo(54),
            },
          ]
        : []),
      {
        id: `dmsg_${space.id}_3`,
        spaceId: space.id,
        channelId: generalId,
        authorId: 'demo_noah',
        authorName: 'Noah Brooks',
        authorPhoto: '',
        body: 'const reviewChecklist = {\n  budgetApproved: true,\n  warrantyChecked: "12 years",\n  targetShipDate: "Q1 2027",\n};',
        messageKind: 'code',
        codeLanguage: 'ts',
        attachmentTitle: 'checklist.ts',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '✅': ['demo_maya', 'demo_liam'] },
        pinned: false,
        edited: false,
        createdAt: minsAgo(22),
        updatedAt: minsAgo(22),
      },
      {
        id: `dmsg_${space.id}_4`,
        spaceId: space.id,
        channelId: generalId,
        authorId: 'demo_maya',
        authorName: 'Maya Lin',
        authorPhoto: '',
        body: 'Dropped the Home canvas layout — let me know what you want pinned.',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '👀': ['demo_liam'] },
        pinned: false,
        edited: false,
        createdAt: minsAgo(8),
        updatedAt: minsAgo(8),
      },
    ];

    channelMessages[channelMsgKey(space.id, designId)] = [
      {
        id: `dmsg_${space.id}_d1`,
        spaceId: space.id,
        channelId: designId,
        authorId: 'demo_liam',
        authorName: 'Liam Patel',
        authorPhoto: '',
        body: 'Graphite mesh vs upholstered fabric — leaning toward mesh for airflow during long calls.',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '👍': ['demo_maya'] },
        pinned: false,
        edited: false,
        createdAt: minsAgo(64),
        updatedAt: minsAgo(64),
      },
      {
        id: `dmsg_${space.id}_d2`,
        spaceId: space.id,
        channelId: designId,
        authorId: 'demo_maya',
        authorName: 'Maya Lin',
        authorPhoto: '',
        body: '{\n  "surface": "#FAFAFA",\n  "accent": "#FF2469",\n  "radius": 12,\n  "contrastCheck": "AA >= 4.5:1"\n}',
        messageKind: 'code',
        codeLanguage: 'json',
        attachmentTitle: 'card-tokens.json',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '🎨': ['demo_liam', 'demo_noah'] },
        pinned: true,
        edited: false,
        createdAt: minsAgo(32),
        updatedAt: minsAgo(32),
      },
    ];

    channelMessages[channelMsgKey(space.id, decisionsId)] = [
      {
        id: `dmsg_${space.id}_dec1`,
        spaceId: space.id,
        channelId: decisionsId,
        authorId: 'demo_noah',
        authorName: 'Noah Brooks',
        authorPhoto: '',
        body: 'Budget sheet looks good for Q1 rollout. Ready to finalize once Maya confirms the finish.',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '✅': ['demo_maya'] },
        pinned: true,
        edited: false,
        createdAt: minsAgo(95),
        updatedAt: minsAgo(95),
      },
      ...(firstNode
        ? [
            {
              id: `dmsg_${space.id}_dec2`,
              spaceId: space.id,
              channelId: decisionsId,
              authorId: 'demo_maya',
              authorName: 'Maya Lin',
              authorPhoto: '',
              body: 'Tracking the final call on this item here — check the Insights funnel before closing.',
              messageKind: 'item' as const,
              codeLanguage: '',
              attachmentTitle: firstNode.title,
              attachmentUrl: '',
              attachmentRefId: firstNode.id,
              attachmentRefKind: 'node' as const,
              replyToId: '',
              replyToAuthor: '',
              replyToExcerpt: '',
              reactions: { '📌': ['demo_noah'] },
              pinned: false,
              edited: false,
              createdAt: minsAgo(48),
              updatedAt: minsAgo(48),
            },
          ]
        : []),
    ];
  });

  const dmMayaLiamId = 'demo_liam__demo_maya';
  const dmMayaNoahId = 'demo_maya__demo_noah';

  const directChats: DirectChat[] = [
    {
      id: dmMayaLiamId,
      uidA: 'demo_liam',
      uidB: 'demo_maya',
      nameA: 'Liam Patel',
      nameB: 'Maya Lin',
      photoA: '',
      photoB: '',
      lastMessageText: 'Sending over the updated keyboard switch comparison in 10.',
      lastMessageAuthor: 'Liam Patel',
      lastMessageAt: minsAgo(15),
      createdAt: minsAgo(600),
      updatedAt: minsAgo(15),
    },
    {
      id: dmMayaNoahId,
      uidA: 'demo_maya',
      uidB: 'demo_noah',
      nameA: 'Maya Lin',
      nameB: 'Noah Brooks',
      photoA: '',
      photoB: '',
      lastMessageText: 'Can you double-check the warranty terms before Friday?',
      lastMessageAuthor: 'Maya Lin',
      lastMessageAt: minsAgo(180),
      createdAt: minsAgo(900),
      updatedAt: minsAgo(180),
    },
  ];

  const directMessages: Record<string, ChatMessage[]> = {
    [dmMayaLiamId]: [
      {
        id: 'ddm_1',
        chatId: dmMayaLiamId,
        authorId: 'demo_maya',
        authorName: 'Maya Lin',
        authorPhoto: '',
        body: 'Hey Liam — how quiet are the tactile switches for open calls?',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: {},
        pinned: false,
        edited: false,
        createdAt: minsAgo(40),
        updatedAt: minsAgo(40),
      },
      {
        id: 'ddm_2',
        chatId: dmMayaLiamId,
        authorId: 'demo_liam',
        authorName: 'Liam Patel',
        authorPhoto: '',
        body: 'Sending over the updated keyboard switch comparison in 10.',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: 'ddm_1',
        replyToAuthor: 'Maya Lin',
        replyToExcerpt: 'Hey Liam — how quiet are the tactile switches for open calls?',
        reactions: { '🙌': ['demo_maya'] },
        pinned: false,
        edited: false,
        createdAt: minsAgo(15),
        updatedAt: minsAgo(15),
      },
    ],
    [dmMayaNoahId]: [
      {
        id: 'ddm_3',
        chatId: dmMayaNoahId,
        authorId: 'demo_maya',
        authorName: 'Maya Lin',
        authorPhoto: '',
        body: 'Can you double-check the warranty terms before Friday?',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: { '👍': ['demo_noah'] },
        pinned: false,
        edited: false,
        createdAt: minsAgo(180),
        updatedAt: minsAgo(180),
      },
    ],
  };

  return {
    channelsBySpace,
    channelMessages,
    directChats,
    directMessages,
  };
}
