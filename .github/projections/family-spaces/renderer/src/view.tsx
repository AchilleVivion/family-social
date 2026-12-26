import {useMemo} from 'react'
import {createStagedTimeline, current, isChanged} from '@githubnext/projections-sdk/kit'
import {CardGrid, ContentView, EmptyDomain, EntityCard, Group, Identifier, RelationshipItem, RelationshipList} from '@githubnext/projections-sdk/kit/react'
import type {RendererProps, ViewOptions} from '@githubnext/projections-sdk/kit/react'
import {bandOf, CardFields, DiffView, kindIcons, kindWords, visibleKeys} from './diff.js'

export const options: ViewOptions = {
  scope: {layout: 'subset'},
  nouns: {
    space: {singular: 'Space', plural: 'Spaces'},
    collection: {singular: 'collection', plural: 'collections'},
    'group-kind': {singular: 'group kind', plural: 'group kinds'},
    policy: {singular: 'policy', plural: 'policies'},
  },
}

const codeFields = new Set(['spaceType', 'skey', 'lexicon', 'oauthScope'])

export function View(props: RendererProps) {
  return props.diff ? <DiffView {...props} /> : <TimelineView {...props} />
}

function TimelineView(props: RendererProps) {
  const {model, schedule, progress, selectedId, onSelect} = props
  const timeline = useMemo(() => createStagedTimeline(model, schedule), [model, schedule])

  const groups = useMemo(() => {
    const byBand = new Map<string, typeof model.entities>()
    for (const row of model.entities) {
      const entity = row.after ?? row.before
      const band = bandOf(entity?.data as Record<string, unknown> | undefined, entity?.kind ?? '')
      byBand.set(band, [...(byBand.get(band) ?? []), row])
    }
    return [...byBand]
  }, [model])

  const relationshipsOf = useMemo(() => {
    const links = new Map<string, typeof model.relationships>()
    for (const link of model.relationships) {
      if (!isChanged(link)) continue
      const ends = [link.before?.from, link.before?.to].map(id => id && model.entityRow.before.get(id))
      ends.push(...[link.after?.from, link.after?.to].map(id => id && model.entityRow.after.get(id)))
      for (const id of new Set(ends)) if (id) links.set(id, [...(links.get(id) ?? []), link])
    }
    return links
  }, [model])

  const {from, to, mix} = timeline.at(progress)
  const outgoing = useMemo(() => {
    const inStage = (index: number) => {
      const stage = timeline.stages[index]
      return stage ? timeline.relationships(stage) : []
    }
    const before = inStage(from)
    const after = inStage(to)
    const ids = new Set(after.map(link => link.row.id))
    const links = new Map<string, {link: (typeof after)[number]; presence: number}[]>()
    const add = (link: (typeof after)[number], presence: number) =>
      links.set(link.from, [...(links.get(link.from) ?? []), {link, presence}])
    for (const link of before) add(link, ids.has(link.row.id) ? 1 : 1 - mix)
    const kept = new Set(before.map(link => link.row.id))
    for (const link of after) if (!kept.has(link.row.id)) add(link, mix)
    return links
  }, [timeline, from, to, mix])
  const rowOf = useMemo(() => new Map(model.entities.map(row => [row.id, row])), [model])

  if (!model.entities.length) return <EmptyDomain>This revision has no Family Spaces.</EmptyDomain>
  return (
    <ContentView>
      {groups.map(([band, rows]) => (
        <Group key={band} title={band}>
          <CardGrid>
            {rows.map(row => {
              const entity = current(row, timeline.local(row.id, progress))
              const emphasis = isChanged(row)
                ? Math.max(props.emphasis(row), ...(relationshipsOf.get(row.id) ?? []).map(link => props.emphasis(link)))
                : 0
              const data = (entity.data ?? {}) as Record<string, unknown>
              const links = outgoing.get(row.id) ?? []
              return (
                <EntityCard
                  key={row.id}
                  id={row.id}
                  kind={kindWords[entity.kind] ?? entity.kind}
                  icon={kindIcons[entity.kind]}
                  label={entity.label}
                  subtitle={
                    typeof data.lexicon === 'string'
                      ? data.lexicon
                      : typeof data.spaceType === 'string'
                        ? `${data.spaceType}/${typeof data.skey === 'string' ? data.skey : ''}`
                        : undefined
                  }
                  subtitleFont="code"
                  identifier={entity.id}
                  selected={selectedId === row.id}
                  onSelect={onSelect}
                  change={row}
                  emphasis={emphasis}
                  presence={timeline.presence(row.id, progress)}
                >
                  {links.length > 0 && (
                    <RelationshipList>
                      {links.map(({link, presence}) => {
                        const target = rowOf.get(link.to)
                        const relationship = current(link.row, timeline.local(link.row.id, progress))
                        return (
                          <RelationshipItem
                            key={link.row.id}
                            id={link.row.id}
                            selected={selectedId === link.row.id}
                            onSelect={onSelect}
                            presence={presence}
                          >
                            {relationship.kind} → {target ? current(target, timeline.local(target.id, progress)).label : link.to}
                          </RelationshipItem>
                        )
                      })}
                    </RelationshipList>
                  )}
                  <CardFields
                    folds={false}
                    fields={visibleKeys(data).map(key => ({
                      key,
                      value: codeFields.has(key) ? <Identifier>{String(data[key] ?? '')}</Identifier> : String(data[key] ?? ''),
                      changed: false,
                    }))}
                  />
                </EntityCard>
              )
            })}
          </CardGrid>
        </Group>
      ))}
    </ContentView>
  )
}
