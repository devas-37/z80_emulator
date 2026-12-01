import { readUIState, writeUIState } from "./ui-state.ts"
import type { Validator } from "./ui-state.ts"

/** Call during component initialization; bind directly to result.value. Scalars avoid deep proxies. */
export function persisted<T>(key: string, fallback: T, valid: Validator<T>) {
    let value = $state.raw<T>(readUIState(key, fallback, valid))
    return {
        get value(): T {
            return value
        },
        set value(next: T) {
            if (!valid(next) || Object.is(next, value)) return
            value = next
            writeUIState(key, next)
        },
    }
}
