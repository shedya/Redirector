import { describe, expect, it } from 'vitest'
import { HistoryStack } from '../shared/utils/history-stack'

interface SampleDraft {
  title: string
  links: string[]
  updatedAt?: string
}

describe('HistoryStack (Card Editor Undo / Redo)', () => {
  it('supports basic record, undo, redo, deep clone isolation, and deduplication', () => {
    const initial: SampleDraft = { title: 'Initial', links: ['a'] }
    const history = new HistoryStack<SampleDraft>(initial)

    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    expect(history.undoCount).toBe(0)
    expect(history.redoCount).toBe(0)

    // Duplicate record should be ignored
    expect(history.record({ title: 'Initial', links: ['a'] })).toBe(false)
    expect(history.canUndo).toBe(false)

    expect(history.record({ title: 'Step 1', links: ['a', 'b'] })).toBe(true)
    expect(history.record({ title: 'Step 2', links: ['a', 'b', 'c'] })).toBe(true)
    expect(history.undoCount).toBe(2)
    expect(history.redoCount).toBe(0)

    const undone1 = history.undo()
    expect(undone1).toEqual({ title: 'Step 1', links: ['a', 'b'] })
    expect(history.undoCount).toBe(1)
    expect(history.redoCount).toBe(1)

    // Mutating the returned object must not corrupt stored snapshots
    undone1!.links.push('mutated')
    const undone0 = history.undo()
    expect(undone0).toEqual({ title: 'Initial', links: ['a'] })
    expect(history.canUndo).toBe(false)
    expect(history.redoCount).toBe(2)

    const redone1 = history.redo()
    expect(redone1).toEqual({ title: 'Step 1', links: ['a', 'b'] })

    // Recording a new branch clears redo future
    expect(history.record({ title: 'New Branch', links: ['x'] })).toBe(true)
    expect(history.canRedo).toBe(false)
    expect(history.redoCount).toBe(0)
    expect(history.undoCount).toBe(2)
  })

  it('coalesces rapid staged edits and still allows immediate undo before debounce commits', () => {
    const history = new HistoryStack<SampleDraft>({ title: 'A', links: [] })

    // Simulate rapid typing: A -> AB -> ABC without committing yet
    expect(history.stage({ title: 'AB', links: [] })).toBe(true)
    expect(history.stage({ title: 'ABC', links: [] })).toBe(true)

    // Undo button should already be enabled even before timer fires
    expect(history.hasPending).toBe(true)
    expect(history.canUndo).toBe(true)
    expect(history.undoCount).toBe(1)

    // Immediate undo reverts the entire coalesced typing burst back to 'A'
    const reverted = history.undo()
    expect(reverted).toEqual({ title: 'A', links: [] })
    expect(history.hasPending).toBe(false)
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(true)

    // Redo restores the staged typing result 'ABC'
    expect(history.redo()).toEqual({ title: 'ABC', links: [] })
  })

  it('commits staged typing before recording a subsequent discrete action', () => {
    const history = new HistoryStack<SampleDraft>({ title: 'Start', links: [] })

    // User types a title (staged) and immediately clicks "Add Link" (discrete)
    history.stage({ title: 'Typed Title', links: [] })
    history.record({ title: 'Typed Title', links: ['spotify'] })

    expect(history.undoCount).toBe(2)
    expect(history.undo()).toEqual({ title: 'Typed Title', links: [] })
    expect(history.undo()).toEqual({ title: 'Start', links: [] })
  })

  it('preserves undo stack across replacePresent (save) and resets cleanly on card switch', () => {
    const history = new HistoryStack<SampleDraft>({ title: 'v1', links: ['a'], updatedAt: 't1' })
    history.stage({ title: 'v2', links: ['a', 'b'], updatedAt: 't1' })

    // Save syncs server updatedAt without clearing past undo steps
    history.replacePresent({ title: 'v2', links: ['a', 'b'], updatedAt: 't2' })
    expect(history.canUndo).toBe(true)
    expect(history.undoCount).toBe(1)
    expect(history.undo()).toEqual({ title: 'v1', links: ['a'], updatedAt: 't1' })

    // Switching cards clears both past and future
    history.reset({ title: 'Other Card', links: [] })
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    expect(history.undo()).toBeNull()
    expect(history.redo()).toBeNull()
  })

  it('enforces maxSize cap on past undo history', () => {
    const history = new HistoryStack<number>(0, { maxSize: 3 })
    history.record(1)
    history.record(2)
    history.record(3)
    history.record(4)

    expect(history.undoCount).toBe(3)
    expect(history.undo()).toBe(3)
    expect(history.undo()).toBe(2)
    expect(history.undo()).toBe(1)
    expect(history.undo()).toBeNull()
  })
})
