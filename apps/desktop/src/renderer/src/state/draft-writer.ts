/** Serialize debounced edits; explicit transitions await flush before changing active ID. */
export function createDraftWriter(write: (id: string, source: string) => Promise<void>, onerror: (error: unknown) => void, delay = 250) {
    let revision = 0
    let pending: { id: string; source: string; revision: number } | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let queue: Promise<void> = Promise.resolve()
    function flush(): Promise<void> {
        clearTimeout(timer)
        timer = undefined
        const edit = pending
        pending = undefined
        const task = queue
            .catch(() => {})
            .then(async () => {
                if (!edit) return
                try {
                    await write(edit.id, edit.source)
                } catch (error) {
                    if (revision === edit.revision && !pending) pending = edit
                    throw error
                }
            })
        queue = task
        return task
    }
    return {
        schedule(id: string, source: string) {
            pending = { id, source, revision: ++revision }
            clearTimeout(timer)
            timer = setTimeout(() => {
                void flush().catch(onerror)
            }, delay)
        },
        flush,
    }
}
