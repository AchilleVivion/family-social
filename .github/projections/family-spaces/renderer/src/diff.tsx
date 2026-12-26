import {useMemo, useState, type ReactNode} from 'react'
import {diffModel, fieldLine, formatValue, isChanged} from '@githubnext/projections-sdk/kit'
import {CardGrid, ContentView, Control, EmptyDomain, EntityCard, Field, Fields, Group, Identifier, RelationshipItem, RelationshipList, Text, ValueChange} from '@githubnext/projections-sdk/kit/react'
import type {DiffRelationship} from '@githubnext/projections-sdk/kit'
import type {RendererProps} from '@githubnext/projections-sdk/kit/react'
import type {SubjectIconName} from '@githubnext/projections-sdk/renderer'

export const kindIcons: Record<string, SubjectIconName> = {
  space: 'schema',
  collection: 'table',
  'group-kind': 'package',
  policy: 'policy',
}

export const kindWords: Record<string, string> = {
  space: 'Space',
  collection: 'Collection',
  'group-kind': 'Group kind',
  policy: 'Policy',
}

const fieldNames: Record<string, string> = {
  spaceType: 'Space type',
  skey: 'Space key',
  purpose: 'Purpose',
  oauthScope: 'OAuth collections',
  lexicon: 'Lexicon',
  writes: 'Writes',
  detail: 'Detail',
  grants: 'Grants',
  publicRead: 'Read',
}

const codeFields = new Set(['spaceType', 'skey', 'lexicon', 'oauthScope'])
const shownFields = 6

export interface CardField {
  key: string
  value: ReactNode
  changed: boolean
}

export function CardFields({fields, folds = true}: {fields: readonly CardField[]; folds?: boolean}) {
  const [open, setOpen] = useState(false)
  if (!fields.length) return null
  const past = folds ? fields.slice(shownFields).filter(field => !field.changed) : []
  const folded = open ? [] : past
  const more = `${past.length} more ${past.length === 1 ? 'field' : 'fields'}`
  return (
    <>
      <Fields>
        {fields
          .filter(field => !folded.includes(field))
          .map(field => (
            <Field key={field.key} name={fieldNames[field.key] ?? field.key} font={codeFields.has(field.key) ? 'code' : 'text'}>
              {field.value}
            </Field>
          ))}
      </Fields>
      {past.length > 0 && (
        <Control still={<Text tone="muted">{more}</Text>} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show fewer fields' : `Show ${more}`}
        </Control>
      )}
    </>
  )
}

export function bandOf(data: Record<string, unknown> | undefined, kind: string): string {
  return typeof data?.band === 'string' && data.band ? data.band : kind
}

export function visibleKeys(data: Record<string, unknown> | undefined, extra: string[] = []): string[] {
  const keys = [...new Set([...Object.keys(data ?? {}), ...extra])].filter(key => key !== 'band').sort()
  const preferred = ['purpose', 'detail', 'writes', 'oauthScope', 'grants', 'publicRead']
  return [...preferred.filter(key => keys.includes(key)), ...keys.filter(key => !preferred.includes(key) && key !== 'spaceType' && key !== 'skey' && key !== 'lexicon')]
}

export function DiffView(props: RendererProps) {
  const {model, selectedId, onSelect} = props
  const diff = useMemo(() => diffModel(model), [model])

  const groups = useMemo(() => {
    const byBand = new Map<string, typeof diff.entities>()
    for (const item of diff.entities) {
      const band = bandOf(item.entity.data as Record<string, unknown> | undefined, item.entity.kind)
      byBand.set(band, [...(byBand.get(band) ?? []), item])
    }
    return [...byBand]
  }, [diff])

  const outgoing = useMemo(() => {
    const links = new Map<string, DiffRelationship[]>()
    for (const part of diff.relationships) links.set(part.from, [...(links.get(part.from) ?? []), part])
    return links
  }, [diff])

  if (!diff.entities.length) return <EmptyDomain>Neither revision has Family Spaces.</EmptyDomain>
  return (
    <ContentView>
      {groups.map(([band, items]) => (
        <Group key={band} title={band}>
          <CardGrid>
            {items.map(item => {
              const emphasis = isChanged(item.row) ? props.emphasis(item.row) : 0
              const label = item.fields.find(field => field.source === 'entity' && field.key === 'label')
              const changed = new Map(item.fields.filter(field => field.source === 'data').map(field => [field.key, field]))
              const keys = visibleKeys(item.entity.data as Record<string, unknown> | undefined, [...changed.keys()])
              const links = outgoing.get(item.id) ?? []
              return (
                <EntityCard
                  key={item.id}
                  id={item.id}
                  kind={kindWords[item.entity.kind] ?? item.entity.kind}
                  icon={kindIcons[item.entity.kind]}
                  label={
                    label ? (
                      <ValueChange layout="inline" before={formatValue(label.before)} after={formatValue(label.after)} />
                    ) : (
                      item.entity.label
                    )
                  }
                  subtitle={
                    typeof item.entity.data?.lexicon === 'string'
                      ? item.entity.data.lexicon
                      : typeof item.entity.data?.spaceType === 'string'
                        ? `${item.entity.data.spaceType}/${item.entity.data.skey ?? ''}`
                        : undefined
                  }
                  subtitleFont="code"
                  identifier={item.entity.id}
                  selected={selectedId === item.id}
                  onSelect={onSelect}
                  change={item.row}
                  emphasis={emphasis}
                  mark={item.change}
                >
                  {links.length > 0 && (
                    <RelationshipList>
                      {links.map(part => (
                        <RelationshipItem
                          key={part.key}
                          id={part.id}
                          selected={selectedId === part.id}
                          onSelect={onSelect}
                          mark={part.change}
                          emphasis={isChanged(part.row) ? props.emphasis(part.row) : 0}
                          {...(part.change !== 'unchanged' ? {changeText: part.change} : {})}
                        >
                          {part.relationship.kind} → {diff.entity(part.to)?.entity.label ?? part.to}
                        </RelationshipItem>
                      ))}
                    </RelationshipList>
                  )}
                  <CardFields
                    fields={keys.map(key => {
                      const field = changed.get(key)
                      const line = field && fieldLine(key, field.before, field.after)
                      const raw = formatValue(item.entity.data?.[key])
                      const value = line ? (
                        <ValueChange variant="text" before={line.before} after={line.after} members={line.members} />
                      ) : codeFields.has(key) ? (
                        <Identifier>{raw}</Identifier>
                      ) : (
                        raw
                      )
                      return {key, value, changed: line !== undefined}
                    })}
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
