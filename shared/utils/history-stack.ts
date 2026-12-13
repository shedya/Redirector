export interface HistoryStackOptions<T> {
  /** Maximum number of past snapshots retained in the undo stack (default: 50). */
  maxSize?: number
  /** Custom serializer for equality comparison and snapshot storage. */
  serialize?: (value: T) => string
  /** Custom deserializer to produce an isolated clone on undo/redo. */
  deserialize?: (raw: string) => T
}

/**
 * Pure, framework-agnostic snapshot Undo/Redo stack with staging support
 * for coalescing rapid edits (such as typing) while remaining immediately
 * undoable before the debounce window completes.
 */
export class HistoryStack<T> {
  private readonly maxSize: number
  private readonly serialize: (value: T) => string
  private readonly deserialize: (raw: string) => T

  private past: string[] = []
  private present: string
  private future: string[] = []
  private pending: string | null = null

  constructor(initial: T, options: HistoryStackOptions<T> = {}) {
    this.maxSize = Math.max(1, options.maxSize ?? 50)
    this.serialize = options.serialize ?? (value => JSON.stringify(value))
    this.deserialize = options.deserialize ?? (raw => JSON.parse(raw) as T)
    this.present = this.serialize(initial)
  }

  get hasPending(): boolean {
    return this.pending !== null && this.pending !== this.present
  }

  get canUndo(): boolean {
    return this.past.length > 0 || this.hasPending
  }

  get canRedo(): boolean {
    return this.future.length > 0 && !this.hasPending
  }

  get undoCount(): number {
    return this.past.length + (this.hasPending ? 1 : 0)
  }

  get redoCount(): number {
    return this.hasPending ? 0 : this.future.length
  }

  /**
   * Resets history stacks around a new baseline snapshot (e.g. switching cards).
   */
  reset(value: T): void {
    this.present = this.serialize(value)
    this.past = []
    this.future = []
    this.pending = null
  }

  /**
   * Replaces the current baseline without clearing past undo steps
   * (e.g. syncing server timestamps after saving the same card).
   */
  replacePresent(value: T): void {
    this.commitPending()
    this.present = this.serialize(value)
    this.pending = null
  }

  /**
   * Stages a new value during continuous edits (e.g. typing).
   * Immediately makes `canUndo` true while allowing rapid updates to coalesce
   * into a single undo checkpoint once `commitPending()` is called.
   */
  stage(value: T): boolean {
    const raw = this.serialize(value)
    if (raw === this.present) {
      this.pending = null
      return false
    }
    this.pending = raw
    return true
  }

  /**
   * Commits any staged snapshot into the undo stack and clears redo future.
   */
  commitPending(): boolean {
    if (this.pending === null || this.pending === this.present) {
      this.pending = null
      return false
    }
    this.pushPresent(this.pending)
    this.pending = null
    return true
  }

  /**
   * Immediately records a discrete snapshot. If an earlier staged snapshot
   * exists and differs from `value`, it is committed first so intermediate
   * typed text is not lost.
   */
  record(value: T): boolean {
    const raw = this.serialize(value)
    if (this.pending !== null && this.pending !== this.present && this.pending !== raw) {
      this.pushPresent(this.pending)
    }
    this.pending = null
    if (raw === this.present) return false
    this.pushPresent(raw)
    return true
  }

  /**
   * Reverts to the previous snapshot and returns a freshly cloned value,
   * or `null` when nothing can be undone.
   */
  undo(): T | null {
    if (this.hasPending) {
      this.commitPending()
    }
    const previous = this.past.pop()
    if (previous === undefined) return null
    this.future.push(this.present)
    this.present = previous
    return this.deserialize(previous)
  }

  /**
   * Re-applies the most recently undone snapshot and returns a freshly cloned
   * value, or `null` when nothing can be redone.
   */
  redo(): T | null {
    if (this.hasPending) return null
    const next = this.future.pop()
    if (next === undefined) return null
    this.past.push(this.present)
    if (this.past.length > this.maxSize) {
      this.past.shift()
    }
    this.present = next
    return this.deserialize(next)
  }

  private pushPresent(nextRaw: string): void {
    this.past.push(this.present)
    if (this.past.length > this.maxSize) {
      this.past.shift()
    }
    this.present = nextRaw
    this.future = []
  }
}
