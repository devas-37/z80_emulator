export type AssemblerId = "sjasmplus" | "z80asm"
export interface AssemblyDiagnostic {
    severity: "error" | "warning"
    message: string
    file?: string
    line?: number
}
export interface MemorySegment {
    address: number
    bytes: number[]
}
export interface SourceMapping {
    file: string
    line: number
    address: number
    bytes: number[]
}
export interface AssemblyRequest {
    source: string
    revision: number
    assembler?: AssemblerId
}
export interface AssemblyResult {
    success: boolean
    revision: number
    segments: MemorySegment[]
    entryPoint: number
    diagnostics: AssemblyDiagnostic[]
    symbols: Record<string, number>
    mappings: SourceMapping[]
    listing: string
    output: string
    durationMs: number
}
export interface AssemblerAPI {
    assemble: (request: AssemblyRequest) => Promise<AssemblyResult>
    cancel: () => Promise<void>
}
