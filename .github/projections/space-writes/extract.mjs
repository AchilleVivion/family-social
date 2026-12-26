// Space write paths: moments, comments, reactions, and messenger records land
// on the member PDS. FamilySocial has no centralized message store.
import {request, result} from '@githubnext/projections-sdk/extractor'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const LEXICONS = 'apps/web/lib/family/lexicons.ts'

const ROUTES = [
  {
    id: 'route:feed-post',
    path: 'apps/web/app/api/family/feed/route.ts',
    method: 'POST',
    label: 'Share a moment',
    band: 'Moments writes',
    handler: 'shareMoment',
    source: 'apps/web/lib/family/feed.ts',
  },
  {
    id: 'route:comment',
    path: 'apps/web/app/api/family/comment/route.ts',
    method: 'POST',
    label: 'Comment on a moment',
    band: 'Moments writes',
    handler: 'commentOnMoment',
    source: 'apps/web/lib/family/interactions.ts',
  },
  {
    id: 'route:reaction',
    path: 'apps/web/app/api/family/reaction/route.ts',
    method: 'POST',
    label: 'React to a moment',
    band: 'Moments writes',
    handler: 'reactToMoment',
    source: 'apps/web/lib/family/interactions.ts',
  },
  {
    id: 'route:messages-post',
    path: 'apps/web/app/api/family/messages/route.ts',
    method: 'POST',
    label: 'Send a chat message',
    band: 'Messenger writes',
    handler: 'sendChatMessage',
    source: 'apps/web/lib/family/chat.ts',
  },
  {
    id: 'route:messages-get',
    path: 'apps/web/app/api/family/messages/route.ts',
    method: 'GET',
    label: 'Load a chat thread',
    band: 'Messenger reads',
    handler: 'loadThread',
    source: 'apps/web/lib/family/chat.ts',
  },
  {
    id: 'route:inbox',
    path: 'apps/web/app/api/family/messages/inbox/route.ts',
    method: 'GET',
    label: 'Messenger inbox',
    band: 'Messenger reads',
    handler: 'loadMessengerInbox',
    source: 'apps/web/lib/family/inbox.ts',
  },
  {
    id: 'route:live',
    path: 'apps/web/app/api/family/messages/live/route.ts',
    method: 'GET',
    label: 'Live messenger stream',
    band: 'Messenger reads',
    handler: 'loadMessengerInbox',
    source: 'apps/web/lib/family/inbox.ts',
  },
  {
    id: 'route:blob',
    path: 'apps/web/app/api/family/blob/route.ts',
    method: 'GET',
    label: 'Fetch a moment photo',
    band: 'Moments reads',
    handler: 'hostBlob',
    source: 'apps/web/lib/family/host.ts',
  },
  {
    id: 'route:feed-get',
    path: 'apps/web/app/api/family/feed/route.ts',
    method: 'GET',
    label: 'Load the moments feed',
    band: 'Moments reads',
    handler: 'loadFeed',
    source: 'apps/web/lib/family/feed.ts',
  },
]

function read(path) {
  try {
    return readFileSync(join(request.root, path), 'utf8')
  } catch {
    return null
  }
}

function exportedStrings(source) {
  const values = {}
  if (!source) return values
  const re = /export const ([A-Z0-9_]+)\s*=\s*"([^"]*)"/g
  let match
  while ((match = re.exec(source))) values[match[1]] = match[2]
  return values
}

function hasExport(source, method) {
  return Boolean(source && new RegExp(`export async function ${method}\\b`).test(source))
}

if (!request.subjectExists(LEXICONS)) {
  result({entities: {}})
} else {
  const constants = exportedStrings(read(LEXICONS))
  const feed = read('apps/web/lib/family/feed.ts') || ''
  const chat = read('apps/web/lib/family/chat.ts') || ''
  const interactions = read('apps/web/lib/family/interactions.ts') || ''
  const groups = read('apps/web/lib/family/groups.ts') || ''

  const entities = {
    'store:member-pds': {
      kind: 'store',
      label: 'Member PDS Spaces',
      data: {
        band: 'Stores',
        holds: 'photos, posts, comments, reactions, chat messages',
        centralizedStore: 'none',
      },
      evidence: [{kind: 'file', source: 'apps/web/lib/family/groups.ts'}],
    },
    'store:group-host': {
      kind: 'store',
      label: 'group-host index',
      data: {
        band: 'Stores',
        holds: 'membership, roles, Space policy; not message bodies or photo binaries',
      },
      evidence: [{kind: 'file', source: 'apps/web/lib/family/host.ts'}],
    },
  }
  const relationships = []

  const writes = []
  if (feed.includes('uploadBlob') && constants.MOMENTS_PHOTO_COLLECTION) {
    writes.push({
      id: 'write:photo',
      label: 'Upload photo blob',
      lexicon: constants.MOMENTS_PHOTO_COLLECTION,
      xrpc: 'com.atproto.repo.uploadBlob then com.atproto.space.createRecord',
      band: 'Moments writes',
      source: 'apps/web/lib/family/feed.ts',
    })
  }
  if (feed.includes('MOMENTS_POST_COLLECTION') && constants.MOMENTS_POST_COLLECTION) {
    writes.push({
      id: 'write:post',
      label: 'Write moment post',
      lexicon: constants.MOMENTS_POST_COLLECTION,
      xrpc: 'com.atproto.space.createRecord',
      band: 'Moments writes',
      source: 'apps/web/lib/family/feed.ts',
    })
  }
  if (interactions.includes('MOMENTS_COMMENT_COLLECTION') && constants.MOMENTS_COMMENT_COLLECTION) {
    writes.push({
      id: 'write:comment',
      label: 'Write comment',
      lexicon: constants.MOMENTS_COMMENT_COLLECTION,
      xrpc: 'com.atproto.space.createRecord',
      band: 'Moments writes',
      source: 'apps/web/lib/family/interactions.ts',
    })
  }
  if (interactions.includes('putMemberSpaceRecord') && constants.MOMENTS_REACTION_COLLECTION) {
    writes.push({
      id: 'write:reaction',
      label: 'Put or clear reaction',
      lexicon: constants.MOMENTS_REACTION_COLLECTION,
      xrpc: 'com.atproto.space.putRecord / deleteRecord',
      band: 'Moments writes',
      source: 'apps/web/lib/family/interactions.ts',
    })
  }
  if (chat.includes('MESSENGER_MESSAGE_COLLECTION') && constants.MESSENGER_MESSAGE_COLLECTION) {
    writes.push({
      id: 'write:message',
      label: 'Write chat message',
      lexicon: constants.MESSENGER_MESSAGE_COLLECTION,
      xrpc: 'com.atproto.space.createRecord',
      band: 'Messenger writes',
      source: 'apps/web/lib/family/chat.ts',
    })
  }
  if (groups.includes('createMemberSpaceRecord')) {
    entities['write:member-space-record'] = {
      kind: 'write',
      label: 'Member Space record helper',
      data: {
        band: 'Stores',
        helper: 'createMemberSpaceRecord',
        destination: 'author PDS Space, not this app',
      },
      evidence: [{kind: 'file', source: 'apps/web/lib/family/groups.ts'}],
    }
    relationships.push({
      id: 'lands:write:member-space-record->store:member-pds',
      kind: 'lands',
      from: 'write:member-space-record',
      to: 'store:member-pds',
    })
  }

  for (const write of writes) {
    entities[write.id] = {
      kind: 'write',
      label: write.label,
      data: {band: write.band, lexicon: write.lexicon, xrpc: write.xrpc},
      evidence: [{kind: 'file', source: write.source}],
    }
    relationships.push({
      id: `lands:${write.id}->store:member-pds`,
      kind: 'lands',
      from: write.id,
      to: 'store:member-pds',
    })
    if (entities['write:member-space-record'] && write.id !== 'write:photo') {
      relationships.push({
        id: `via:${write.id}->write:member-space-record`,
        kind: 'via',
        from: write.id,
        to: 'write:member-space-record',
      })
    }
  }

  const routeWrites = {
    'route:feed-post': ['write:photo', 'write:post'],
    'route:comment': ['write:comment'],
    'route:reaction': ['write:reaction'],
    'route:messages-post': ['write:message'],
    'route:feed-get': [],
    'route:messages-get': [],
    'route:inbox': [],
    'route:live': [],
    'route:blob': [],
  }

  for (const route of ROUTES) {
    const source = read(route.path)
    if (!hasExport(source, route.method)) continue
    const httpPath = '/' + route.path.replace(/^apps\/web\/app/, '').replace(/\/route\.ts$/, '')
    entities[route.id] = {
      kind: 'route',
      label: route.label,
      data: {
        band: route.band,
        path: `${route.method} ${httpPath}`,
        handler: route.handler,
      },
      evidence: [{kind: 'file', source: route.path}],
    }
    for (const writeId of routeWrites[route.id] || []) {
      if (!entities[writeId]) continue
      relationships.push({
        id: `starts:${route.id}->${writeId}`,
        kind: 'starts',
        from: route.id,
        to: writeId,
      })
    }
    if (route.band.endsWith('reads')) {
      const target = route.id === 'route:blob' ? 'store:group-host' : 'store:member-pds'
      relationships.push({
        id: `reads:${route.id}->${target}`,
        kind: 'reads',
        from: route.id,
        to: target,
      })
    }
  }

  result({entities, relationships})
}
