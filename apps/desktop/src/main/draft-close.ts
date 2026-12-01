/** A close is committed only after renderer edits and the recovery file are flushed. */
export function draftCloseGuard(options: { flush: () => Promise<void>; close: () => void; onerror: (error: unknown) => Promise<void> }) {
    let approved = false
    let pending: Promise<void> | undefined
    return (event: { preventDefault(): void }): Promise<void> | undefined => {
        if (approved) return
        event.preventDefault()
        if (pending) return pending
        pending = (async () => {
            try {
                await options.flush()
                approved = true
                options.close()
            } catch (error) {
                await options.onerror(error)
            } finally {
                pending = undefined
            }
        })()
        return pending
    }
}
