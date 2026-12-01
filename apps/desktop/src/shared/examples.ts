export interface AsmExample {
    id: string
    title: string
    category: string
    filename: string
    description: string
    source: string
}
export interface ExamplesAPI {
    list: () => Promise<AsmExample[]>
}
