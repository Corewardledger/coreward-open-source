import { openDB } from 'idb'
import type { SyncEvent } from '../types/domain'

const DB_NAME = 'coreward-atlas'
const STORE = 'sync-events'

async function db() {
  return openDB(DB_NAME, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'id' })
      }
    },
  })
}

export async function enqueueEvent(event: SyncEvent): Promise<void> {
  const database = await db()
  await database.put(STORE, event)
}

export async function listQueuedEvents(organizationId: string): Promise<SyncEvent[]> {
  const database = await db()
  const all = (await database.getAll(STORE)) as SyncEvent[]
  return all
    .filter((event) => event.organizationId === organizationId)
    .sort((a, b) => {
      const left = new Date(a.occurredAt).getTime()
      const right = new Date(b.occurredAt).getTime()
      return left - right
    })
}

export async function removeQueuedEvents(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const database = await db()
  const tx = database.transaction(STORE, 'readwrite')
  for (const id of ids) {
    await tx.store.delete(id)
  }
  await tx.done
}

export async function clearAllQueuedEvents(): Promise<void> {
  const database = await db()
  await database.clear(STORE)
}
