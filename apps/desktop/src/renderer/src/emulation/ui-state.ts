import type { ExecutionSnapshot } from "../../../shared/emulation"

export function sameCpu(a: ExecutionSnapshot["cpu"], b: ExecutionSnapshot["cpu"]): boolean {
    for (const key of Object.keys(a) as (keyof typeof a)[]) {
        if (key === "flags" || key === "flags_prime") {
            for (const flag of Object.keys(a[key]) as (keyof typeof a.flags)[]) if (a[key][flag] !== b[key][flag]) return false
        } else if (a[key] !== b[key]) return false
    }
    return true
}
export function sameBus(a: ExecutionSnapshot["bus"], b: ExecutionSnapshot["bus"]): boolean {
    return (
        a.address === b.address &&
        a.data === b.data &&
        a.dataDriven === b.dataDriven &&
        a.machineCycle === b.machineCycle &&
        a.tState === b.tState &&
        a.operation === b.operation &&
        Object.keys(a.signals).every((key) => a.signals[key as keyof typeof a.signals] === b.signals[key as keyof typeof b.signals])
    )
}
