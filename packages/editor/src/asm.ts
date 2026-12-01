import { StreamLanguage } from "@codemirror/language"
import { tags } from "@lezer/highlight"

const instructions = new Set(
    `adc add and bit call ccf cp cpd cpdr cpi cpir cpl daa dec di djnz ei ex exx halt im in inc ind indr ini inir jp jr ld ldd lddr ldi ldir neg nop or otdr otir out outd outi pop push res ret reti retn rl rla rlc rlca rld rr rra rrc rrca rrd rst sbc scf set sla sll sra srl sub xor`.split(
        " ",
    ),
)
const registers = new Set(`a f b c d e h l af bc de hl af' bc' de' hl' ix iy ixh ixl iyh iyl sp pc i r`.split(" "))
const conditions = new Set("nz z nc c po pe p m".split(" "))
const directives = new Set(
    `org equ defl db defb byte dw defw word dd dword ds defs block align include incbin device output savebin savesna end entry macro endm rept endr dup edup if ifdef ifndef else elseif endif assert display module endmodule struct ends namespace endnamespace`.split(
        " ",
    ),
)

/** Lexical coloring only. SjASMPlus remains responsible for assembly and validation. */
export const z80Assembly = StreamLanguage.define<{ blockComment: boolean }>({
    name: "z80-assembly",
    startState: () => ({ blockComment: false }),
    token(stream, state) {
        if (state.blockComment) {
            if (stream.skipTo("*/")) {
                stream.match("*/")
                state.blockComment = false
            } else stream.skipToEnd()
            return "comment"
        }
        if (stream.eatSpace()) return null
        if (stream.match("/*")) {
            state.blockComment = true
            return "comment"
        }
        if (stream.match(";") || stream.match("//")) {
            stream.skipToEnd()
            return "comment"
        }
        if (stream.match(/"(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)/)) return "string"
        if (stream.match(/(?:\$[\da-f]+|0x[\da-f]+|[\da-f]+h\b|0b[01]+|%[01]+|[01]+b\b|\d+\b)/i)) return "number"
        if (stream.match(/[a-z_.@?][\w.@?]*'?/i)) {
            const word = stream.current().toLowerCase()
            if (stream.match(/\s*:/, false)) return "label"
            if (directives.has(word.replace(/^\./, ""))) return "directive"
            if (instructions.has(word)) return "keyword"
            if (registers.has(word)) return "register"
            if (conditions.has(word)) return "condition"
            return "variableName"
        }
        if (stream.match(/[()[\]]/)) return "bracket"
        if (stream.match(/[,:]/)) return "separator"
        if (stream.match(/[-+*/%=<>!&|^~]+/)) return "operator"
        stream.next()
        return null
    },
    tokenTable: {
        register: tags.special(tags.variableName),
        condition: tags.bool,
        directive: tags.processingInstruction,
        label: tags.labelName,
    },
    languageData: { commentTokens: { line: ";", block: { open: "/*", close: "*/" } } },
})
