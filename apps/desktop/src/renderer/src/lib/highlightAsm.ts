import Prism from "prismjs"

// Display-only grammar. Validation and assembly belong to SjASMPlus.
const grammar: Prism.Grammar = {
    comment: { pattern: /;[^\r\n]*|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/, greedy: true },
    string: { pattern: /"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'/, greedy: true },
    number: /\$[\da-f]+\b|\b0x[\da-f]+\b|\b[\da-f]+h\b|\b0b[01]+\b|%[01]+\b|\b[01]+b\b|\b\d+\b/i,
    label: { pattern: /\b[a-z_][\w.]*\s*(?=:)/i, alias: "label" },
    directive: { pattern: /\b(?:org|equ|db|dw|ds|defb|defw|defs|include|incbin|macro|endm|if|else|endif|device|end)\b/i, alias: "directive" },
    keyword:
        /\b(?:adc|add|and|bit|call|ccf|cp|cpd|cpdr|cpi|cpir|cpl|daa|dec|di|djnz|ei|ex|exx|halt|im|in|inc|ind|indr|ini|inir|jp|jr|ld|ldd|lddr|ldi|ldir|neg|nop|or|otdr|otir|out|outd|outi|pop|push|res|ret|reti|retn|rl|rla|rlc|rlca|rld|rr|rra|rrc|rrca|rrd|rst|sbc|scf|set|sla|sll|sra|srl|sub|xor)\b/i,
    register: { pattern: /\b(?:af|bc|de|hl)'|\b(?:af|bc|de|hl|ixh|ixl|iyh|iyl|ix|iy|sp|pc|a|f|b|c|d|e|h|l|i|r)\b/i, alias: "register" },
    operator: /[-+*/%=<>!&|^~]+/,
    punctuation: /[()[\],:]/,
}

/** Prism escapes the input before generating trusted token markup. */
export function highlightAsm(source: string): string {
    return Prism.highlight(source, grammar, "z80")
}
