// Family Spaces, lexicons, and group kinds for FamilySocial.
// Reads lexicon constants, OAuth space scopes, and Space policy from the
// examined revision. IDs stay stable when unrelated files move.
import {request, result} from '@githubnext/projections-sdk/extractor'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const LEXICONS = 'apps/web/lib/family/lexicons.ts'
const CONFIG = 'apps/web/lib/config.ts'
const POLICY = 'apps/web/lib/family/policy.ts'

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

function spaceScopes(source) {
  const scopes = []
  if (!source) return scopes
  const re = /"(space:[^"]+)"/g
  let match
  while ((match = re.exec(source))) scopes.push(match[1])
  return scopes
}

function policyRoles(source) {
  const grants = []
  if (!source) return grants
  const re = /\{\s*role:\s*"([^"]+)",\s*read:\s*(true|false),\s*write:\s*(true|false)\s*\}/g
  let match
  while ((match = re.exec(source))) {
    grants.push({role: match[1], read: match[2] === 'true', write: match[3] === 'true'})
  }
  return grants
}

function publicRead(source) {
  if (!source) return null
  const match = source.match(/publicRead:\s*(true|false)/)
  return match ? match[1] === 'true' : null
}

if (!request.subjectExists(LEXICONS)) {
  result({entities: {}})
} else {
  const constants = exportedStrings(read(LEXICONS))
  const configSource = read(CONFIG)
  const policySource = read(POLICY)
  const scopes = spaceScopes(configSource)
  const grants = policyRoles(policySource)
  const isPublicRead = publicRead(policySource)

  const entities = {}
  const relationships = []

  const spaces = [
    {
      id: 'space:moments',
      label: 'Moments Space',
      typeKey: 'MOMENTS_SPACE_TYPE',
      skeyKey: 'MOMENTS_SPACE_KEY',
      band: 'Moments',
      purpose: 'Famileo feed of photos, posts, comments, and reactions',
      kinds: ['famileo'],
    },
    {
      id: 'space:messenger',
      label: 'Messenger Space',
      typeKey: 'MESSENGER_SPACE_TYPE',
      skeyKey: 'MESSENGER_SPACE_KEY',
      band: 'Messenger',
      purpose: constants.CONTACT_SPACE_TYPE
        ? 'Group chat records; this server does not store messages'
        : 'Group and contact chat records; this server does not store messages',
      kinds: ['famileo', 'messenger-only', 'contact-chat'],
    },
    {
      id: 'space:contact',
      label: 'Contact chat Space',
      typeKey: 'CONTACT_SPACE_TYPE',
      skeyKey: '',
      band: 'Messenger',
      purpose: 'One-to-one chat owned by the inviter; only the two contacts can read or write',
      kinds: ['contact-chat'],
    },
    {
      id: 'space:contact-inbox',
      label: 'Contact request mailbox',
      typeKey: 'CONTACT_INBOX_SPACE_TYPE',
      skeyKey: 'CONTACT_INBOX_SPACE_KEY',
      band: 'Messenger',
      purpose: 'Contact requests that only the recipient can read',
      kinds: ['member'],
    },
    {
      id: 'space:inbox',
      label: 'Inbox Space',
      typeKey: 'INBOX_SPACE_TYPE',
      skeyKey: 'INBOX_SPACE_KEY',
      band: 'Atmosphere Groups',
      purpose: 'Per-member inbox for invites and notifications',
      kinds: ['member'],
    },
    {
      id: 'space:members',
      label: 'Members Space',
      typeKey: 'MEMBERS_SPACE_TYPE',
      skeyKey: 'MEMBERS_SPACE_KEY',
      band: 'Atmosphere Groups',
      purpose: 'Membership, roles, and Space index for the family group',
      kinds: ['group'],
    },
  ]

  const collections = [
    {
      id: 'collection:moments-photo',
      label: 'Moment photo',
      key: 'MOMENTS_PHOTO_COLLECTION',
      space: 'space:moments',
      band: 'Moments',
      writes: 'Photo blob reference on the member PDS',
    },
    {
      id: 'collection:moments-post',
      label: 'Moment post',
      key: 'MOMENTS_POST_COLLECTION',
      space: 'space:moments',
      band: 'Moments',
      writes: 'Caption-only moment',
    },
    {
      id: 'collection:moments-comment',
      label: 'Moment comment',
      key: 'MOMENTS_COMMENT_COLLECTION',
      space: 'space:moments',
      band: 'Moments',
      writes: 'Comment on a moment',
    },
    {
      id: 'collection:moments-reaction',
      label: 'Moment reaction',
      key: 'MOMENTS_REACTION_COLLECTION',
      space: 'space:moments',
      band: 'Moments',
      writes: 'FamilySocial emoji reaction; Grain pool has none',
    },
    {
      id: 'collection:messenger-message',
      label: 'Chat message',
      key: 'MESSENGER_MESSAGE_COLLECTION',
      space: 'space:messenger',
      band: 'Messenger',
      writes: constants.CONTACT_SPACE_TYPE ? 'Group message record' : 'Group or contact message record',
    },
    {
      id: 'collection:messenger-grain',
      label: 'Grain chat message',
      key: 'GRAIN_CHAT_MESSAGE_COLLECTION',
      space: 'space:messenger',
      band: 'Messenger',
      writes: 'Read-compatible Grain chat records',
    },
    {
      id: 'collection:contact-message',
      label: 'Contact message',
      key: 'CONTACT_MESSAGE_COLLECTION',
      space: 'space:contact',
      band: 'Messenger',
      writes: 'One-to-one message record',
    },
    {
      id: 'collection:contact-member',
      label: 'Contact acceptance',
      key: 'CONTACT_MEMBER_COLLECTION',
      space: 'space:contact',
      band: 'Messenger',
      writes: 'Acceptance written by the invitee',
    },
    {
      id: 'collection:contact-request',
      label: 'Contact request',
      key: 'CONTACT_REQUEST_COLLECTION',
      space: 'space:contact-inbox',
      band: 'Messenger',
      writes: 'Request left in the recipient mailbox',
    },
    {
      id: 'collection:invite',
      label: 'Invite',
      key: 'INVITE_COLLECTION',
      space: 'space:inbox',
      band: 'Atmosphere Groups',
      writes: 'Invite written into a member inbox',
    },
    {
      id: 'collection:membership',
      label: 'Membership',
      key: 'MEMBERSHIP_COLLECTION',
      space: 'space:members',
      band: 'Atmosphere Groups',
      writes: 'Member row on the group account',
    },
    {
      id: 'collection:role',
      label: 'Role',
      key: 'ROLE_COLLECTION',
      space: 'space:members',
      band: 'Atmosphere Groups',
      writes: 'Admin and member role records',
    },
  ]

  const kinds = [
    {
      id: 'kind:famileo',
      label: 'Famileo group',
      band: 'Group kinds',
      spaces: ['space:moments', 'space:messenger'],
      detail: 'Moments feed plus messenger',
    },
    {
      id: 'kind:messenger-only',
      label: 'Messenger-only group',
      band: 'Group kinds',
      spaces: ['space:messenger'],
      detail: constants.MESSENGER_ONLY_MARKER || 'Messenger Space only',
    },
    {
      id: 'kind:contact-chat',
      label: 'Contact chat',
      band: 'Group kinds',
      spaces: [constants.CONTACT_SPACE_TYPE ? 'space:contact' : 'space:messenger'],
      detail: constants.CONTACT_SPACE_TYPE
        ? 'One-to-one Space between two contacts'
        : constants.CONTACT_CHAT_MARKER || 'Two-person messenger group',
    },
  ]

  for (const space of spaces) {
    const spaceType = constants[space.typeKey]
    const skey = constants[space.skeyKey]
    if (!spaceType) continue
    const scope = scopes.find(value => value.startsWith(`space:${spaceType}`))
    entities[space.id] = {
      kind: 'space',
      label: space.label,
      data: {
        band: space.band,
        spaceType,
        skey: skey || '',
        purpose: space.purpose,
        ...(scope
          ? {
              oauthScope: [...scope.matchAll(/collection=([^&\s"]+)/g)].map(match => match[1]).join(', ') || scope,
            }
          : {}),
      },
      evidence: [{kind: 'file', source: LEXICONS}],
    }
  }

  for (const collection of collections) {
    const lexicon = constants[collection.key]
    if (!lexicon || !entities[collection.space]) continue
    entities[collection.id] = {
      kind: 'collection',
      label: collection.label,
      data: {
        band: collection.band,
        lexicon,
        writes: collection.writes,
      },
      evidence: [{kind: 'file', source: LEXICONS}],
    }
    relationships.push({
      id: `holds:${collection.space}->${collection.id}`,
      kind: 'holds',
      from: collection.space,
      to: collection.id,
    })
  }

  for (const kind of kinds) {
    entities[kind.id] = {
      kind: 'group-kind',
      label: kind.label,
      data: {band: kind.band, detail: kind.detail},
      evidence: [{kind: 'file', source: LEXICONS}],
    }
    for (const spaceId of kind.spaces) {
      if (!entities[spaceId]) continue
      relationships.push({
        id: `uses:${kind.id}->${spaceId}`,
        kind: 'uses',
        from: kind.id,
        to: spaceId,
      })
    }
  }

  if (grants.length) {
    entities['policy:member-space'] = {
      kind: 'policy',
      label: 'Member Space policy',
      data: {
        band: 'Access',
        grants: grants.map(grant => `${grant.role}: read ${grant.read ? 'yes' : 'no'}, write ${grant.write ? 'yes' : 'no'}`).join('; '),
        publicRead: isPublicRead === true ? 'public' : 'group ACL only',
      },
      evidence: [{kind: 'file', source: POLICY}],
    }
    for (const spaceId of ['space:moments', 'space:messenger']) {
      if (!entities[spaceId]) continue
      relationships.push({
        id: `governs:policy:member-space->${spaceId}`,
        kind: 'governs',
        from: 'policy:member-space',
        to: spaceId,
      })
    }
  }

  result({entities, relationships})
}
