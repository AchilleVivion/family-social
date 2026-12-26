// Host wiring: Next.js on Vercel, group-host on Fly.io, ATProto OAuth, public PDSes.
import {request, result} from '@githubnext/projections-sdk/extractor'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const FILES = {
  fly: 'deploy/group-host/fly.toml',
  docker: 'deploy/group-host/Dockerfile',
  caddy: 'deploy/group-host/Caddyfile',
  start: 'deploy/group-host/start.sh',
  config: 'apps/web/lib/config.ts',
  oauth: 'apps/web/lib/atproto/oauth.ts',
  host: 'apps/web/lib/family/host.ts',
  env: '.env.example',
  webEnv: 'apps/web/.env.example',
  login: 'apps/web/app/api/auth/login/route.ts',
  callback: 'apps/web/app/api/auth/callback/route.ts',
  metadata: 'apps/web/app/oauth-client-metadata.json/route.ts',
  jwks: 'apps/web/app/.well-known/jwks.json/route.ts',
  ci: '.github/workflows/ci.yml',
}

function read(path) {
  try {
    return readFileSync(join(request.root, path), 'utf8')
  } catch {
    return null
  }
}

function envKeys(source) {
  if (!source) return []
  return [...source.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map(match => match[1])
}

function tomlString(source, key) {
  if (!source) return null
  const match = source.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]+)"`, 'm'))
  return match ? match[1] : null
}

if (!request.subjectExists(FILES.config) && !request.subjectExists(FILES.fly)) {
  result({entities: {}})
} else {
  const fly = read(FILES.fly)
  const docker = read(FILES.docker)
  const caddy = read(FILES.caddy)
  const start = read(FILES.start)
  const config = read(FILES.config)
  const host = read(FILES.host)
  const env = [read(FILES.env), read(FILES.webEnv)].filter(Boolean).join('\n')
  const ci = read(FILES.ci)
  const keys = [...new Set(envKeys(env))]

  const flyApp = tomlString(fly, 'app')
  const region = tomlString(fly, 'primary_region')
  const volume = fly?.match(/source\s*=\s*"([^"]+)"/)?.[1]
  const groupHostImage = docker?.match(/FROM\s+(ghcr\.io\/bluesky-social\/group-host:[^\s]+)/)?.[1]
  const caddyImage = docker?.match(/FROM\s+(caddy:[^\s]+)/)?.[1]
  const hostPort = start?.match(/PORT=(\d+)\s+DATA_DIR=.*group-host/)?.[1]
  const consolePort = start?.match(/^PORT=(\d+)/m)?.[1]
  const callback = config?.match(/OAUTH_CALLBACK_PATH\s*=\s*"([^"]+)"/)?.[1]
  const metadataPath = config?.match(/CLIENT_METADATA_PATH\s*=\s*"([^"]+)"/)?.[1]
  const jwksPath = config?.match(/JWKS_PATH\s*=\s*"([^"]+)"/)?.[1]

  const entities = {
    'host:vercel': {
      kind: 'host',
      label: 'Next.js on Vercel',
      data: {
        band: 'Hosts',
        role: 'Product UI, ATProto OAuth client, Space reads and writes',
        storesMessages: 'no centralized message store',
      },
      evidence: [{kind: 'file', source: FILES.config}],
    },
    'host:fly': {
      kind: 'host',
      label: 'group-host on Fly.io',
      data: {
        band: 'Hosts',
        app: flyApp || 'family-social-group-host',
        region: region || '',
        volume: volume || '',
        role: 'Family DID, membership, Space policy, group OAuth',
      },
      evidence: fly ? [{kind: 'file', source: FILES.fly}] : [],
    },
    'host:pds': {
      kind: 'host',
      label: 'Member PDS',
      data: {
        band: 'Hosts',
        role: 'Account, Space records, and photo blobs',
      },
      evidence: [{kind: 'file', source: FILES.oauth}],
    },
  }

  const relationships = [
    {id: 'talks:host:vercel->host:pds', kind: 'talks', from: 'host:vercel', to: 'host:pds'},
    {id: 'talks:host:vercel->host:fly', kind: 'talks', from: 'host:vercel', to: 'host:fly'},
  ]

  if (request.subjectExists(FILES.login)) {
    entities['route:login'] = {
      kind: 'route',
      label: 'Start ATProto OAuth',
      data: {band: 'ATProto OAuth', path: 'POST /api/auth/login'},
      evidence: [{kind: 'file', source: FILES.login}],
    }
    relationships.push({id: 'serves:host:vercel->route:login', kind: 'serves', from: 'host:vercel', to: 'route:login'})
    relationships.push({id: 'authorizes:route:login->host:pds', kind: 'authorizes', from: 'route:login', to: 'host:pds'})
  }

  if (request.subjectExists(FILES.callback) && callback) {
    entities['route:callback'] = {
      kind: 'route',
      label: 'OAuth callback',
      data: {band: 'ATProto OAuth', path: callback},
      evidence: [{kind: 'file', source: FILES.callback}],
    }
    relationships.push({id: 'serves:host:vercel->route:callback', kind: 'serves', from: 'host:vercel', to: 'route:callback'})
    relationships.push({id: 'returns:host:pds->route:callback', kind: 'returns', from: 'host:pds', to: 'route:callback'})
  }

  if (request.subjectExists(FILES.metadata) && metadataPath) {
    entities['route:client-metadata'] = {
      kind: 'route',
      label: 'OAuth client metadata',
      data: {band: 'ATProto OAuth', path: metadataPath},
      evidence: [{kind: 'file', source: FILES.metadata}],
    }
    relationships.push({
      id: 'serves:host:vercel->route:client-metadata',
      kind: 'serves',
      from: 'host:vercel',
      to: 'route:client-metadata',
    })
    relationships.push({
      id: 'fetches:host:pds->route:client-metadata',
      kind: 'fetches',
      from: 'host:pds',
      to: 'route:client-metadata',
    })
  }

  if (request.subjectExists(FILES.jwks) && jwksPath) {
    entities['route:jwks'] = {
      kind: 'route',
      label: 'OAuth JWKS',
      data: {band: 'ATProto OAuth', path: jwksPath},
      evidence: [{kind: 'file', source: FILES.jwks}],
    }
    relationships.push({id: 'serves:host:vercel->route:jwks', kind: 'serves', from: 'host:vercel', to: 'route:jwks'})
  }

  if (host) {
    const methods = [
      ['xrpc:hostQuery', 'Group-host XRPC query', 'hostQuery'],
      ['xrpc:hostProcedure', 'Group-host XRPC procedure', 'hostProcedure'],
      ['xrpc:getGroupAuth', 'getGroupAuth DPoP', 'getGroupAuth'],
      ['xrpc:groupSpaceQuery', 'Space query on member PDS', 'groupSpaceQuery'],
      ['xrpc:groupSpaceProcedure', 'Space write on member PDS', 'groupSpaceProcedure'],
      ['xrpc:hostBlob', 'Space blob via group host', 'hostBlob'],
    ]
    for (const [id, label, name] of methods) {
      if (!host.includes(`export async function ${name}`) && !host.includes(`export function ${name}`)) continue
      entities[id] = {
        kind: 'xrpc',
        label,
        data: {
          band: 'App to hosts',
          helper: name,
          via: name.startsWith('groupSpace') || name === 'hostBlob' ? 'member PDS after group auth' : 'group-host',
        },
        evidence: [{kind: 'file', source: FILES.host}],
      }
      relationships.push({id: `calls:host:vercel->${id}`, kind: 'calls', from: 'host:vercel', to: id})
      if (name.startsWith('groupSpace')) {
        relationships.push({id: `reaches:${id}->host:pds`, kind: 'reaches', from: id, to: 'host:pds'})
        relationships.push({id: `auths:${id}->host:fly`, kind: 'auths', from: id, to: 'host:fly'})
      } else if (name === 'hostBlob') {
        relationships.push({id: `reaches:${id}->host:fly`, kind: 'reaches', from: id, to: 'host:fly'})
      } else {
        relationships.push({id: `reaches:${id}->host:fly`, kind: 'reaches', from: id, to: 'host:fly'})
      }
    }
  }

  if (start) {
    entities['process:group-host'] = {
      kind: 'process',
      label: 'group-host',
      data: {band: 'Fly processes', port: hostPort || '2600', image: groupHostImage || ''},
      evidence: [{kind: 'file', source: FILES.start}],
    }
    entities['process:console'] = {
      kind: 'process',
      label: 'Group console',
      data: {band: 'Fly processes', port: consolePort || '2601'},
      evidence: [{kind: 'file', source: FILES.start}],
    }
    entities['process:caddy'] = {
      kind: 'process',
      label: 'Caddy',
      data: {
        band: 'Fly processes',
        listen: ':8080',
        image: caddyImage || '',
        hostPaths: caddy?.includes('/xrpc/*') ? '/xrpc /oauth /.well-known /img /console/client-metadata.json' : '',
      },
      evidence: [{kind: 'file', source: FILES.caddy}],
    }
    relationships.push(
      {id: 'runs:host:fly->process:caddy', kind: 'runs', from: 'host:fly', to: 'process:caddy'},
      {id: 'proxies:process:caddy->process:group-host', kind: 'proxies', from: 'process:caddy', to: 'process:group-host'},
      {id: 'proxies:process:caddy->process:console', kind: 'proxies', from: 'process:caddy', to: 'process:console'},
    )
  }

  if (keys.length) {
    entities['config:env'] = {
      kind: 'config',
      label: 'Public env placeholders',
      data: {band: 'Config', keys: keys.join(', ')},
      evidence: [{kind: 'file', source: FILES.env}],
    }
    relationships.push({id: 'configures:config:env->host:vercel', kind: 'configures', from: 'config:env', to: 'host:vercel'})
    if (keys.includes('NEXT_PUBLIC_GROUP_HOST_URL') || keys.includes('NEXT_PUBLIC_GROUP_HOST_URL_DEV')) {
      relationships.push({id: 'points:config:env->host:fly', kind: 'points', from: 'config:env', to: 'host:fly'})
    }
  }

  if (ci) {
    if (ci.includes('deploy-production:') || ci.includes('vercel --prod')) {
      entities['deploy:vercel'] = {
        kind: 'deploy',
        label: 'Vercel production deploy',
        data: {band: 'Deploys', trigger: 'push to main'},
        evidence: [{kind: 'file', source: FILES.ci}],
      }
      relationships.push({id: 'deploys:deploy:vercel->host:vercel', kind: 'deploys', from: 'deploy:vercel', to: 'host:vercel'})
    }
    if (ci.includes('deploy-group-host:') || ci.includes('flyctl deploy')) {
      entities['deploy:fly'] = {
        kind: 'deploy',
        label: 'Fly group-host deploy',
        data: {band: 'Deploys', trigger: 'push to main', dockerfile: 'deploy/group-host/Dockerfile'},
        evidence: [{kind: 'file', source: FILES.ci}],
      }
      relationships.push({id: 'deploys:deploy:fly->host:fly', kind: 'deploys', from: 'deploy:fly', to: 'host:fly'})
    }
  }

  result({entities, relationships})
}
