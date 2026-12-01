import type { SerialChooserAPI } from "../../shared/hardware"
import type { FilesAPI } from "../../shared/files"
import type { AssemblerAPI } from "../../shared/assembly"
import type { ExamplesAPI } from "../../shared/examples"
declare global {
    interface Window {
        desktop: {
            readonly platform: string
            getDisplay(): Promise<import("../../shared/display").DisplayInfo>
            onDisplay(listener: (display: import("../../shared/display").DisplayInfo) => void): () => void
        }
        serialChooser: SerialChooserAPI
        files: FilesAPI
        examples: ExamplesAPI
        assembler: AssemblerAPI
    }
}
export {}
