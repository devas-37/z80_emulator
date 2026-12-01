export interface Instruction {
    name: string
    group: string
    title: string
    syntax: string[]
    description: string
    flags: string
    example: string
    result: string
    note?: string
}
const items: Instruction[] = []
function add(
    name: string,
    group: string,
    title: string,
    syntax: string[],
    description: string,
    flags: string,
    example: string,
    result: string,
    note?: string,
) {
    items.push({ name, group, title, syntax, description, flags, example, result, note })
}
const load = "Yuklash va almashish",
    math = "Arifmetika va mantiq",
    rotate = "Siljitish va aylantirish",
    bits = "Bitlar",
    flow = "O‘tish va stack",
    block = "Blok amallari",
    port = "Kiritish / chiqarish",
    control = "CPU boshqaruvi"
add(
    "LD",
    load,
    "Qiymatni ko‘chirish",
    [
        "LD r,r / LD r,n / LD r,(HL) / LD (HL),r / LD (HL),n",
        "LD A,(BC|DE|nn) / LD (BC|DE|nn),A",
        "LD rr,nn / LD rr,(nn) / LD (nn),rr",
        "LD SP,HL|IX|IY / LD I|R,A / LD A,I|R",
        "LD r,(IX|IY+d) / LD (IX|IY+d),r|n",
    ],
    "Manbadagi qiymatni qabul qiluvchiga nusxalaydi. Manba saqlanadi. 16-bit qiymatlar xotirada kichik bayt birinchi tartibida saqlanadi.",
    "Odatda o‘zgarmaydi. LD A,I va LD A,R: S/Z yangilanadi, H=N=0, P/V=IFF2; C saqlanadi.",
    "LD A, $2A\nLD HL, $8000\nLD (HL), A\nLD BC, $1234\nLD ($8100), BC\nHALT",
    "A=$2A, [$8000]=$2A, [$8100]=$34 va [$8101]=$12.",
    "rr=BC,DE,HL,SP,IX,IY; r=B,C,D,E,H,L,A. Registrlar orasida bevosita LD BC,DE yo‘q.",
)
add(
    "PUSH",
    flow,
    "Stackka yozish",
    ["PUSH BC|DE|HL|AF|IX|IY"],
    "SP ni 2 ga kamaytirib, registr juftligini stackka yozadi. Stack kichik manzillar tomon o‘sadi.",
    "O‘zgarmaydi.",
    "LD SP, $FFFE\nLD BC, $1234\nPUSH BC\nHALT",
    "SP=$FFFC; [$FFFC]=$34, [$FFFD]=$12.",
)
add(
    "POP",
    flow,
    "Stackdan o‘qish",
    ["POP BC|DE|HL|AF|IX|IY"],
    "Stackdagi 16-bit qiymatni registr juftligiga olib, SP ni 2 ga oshiradi.",
    "POP AF F registrini ham yuklaydi; qolganlari flaglarni o‘zgartirmaydi.",
    "LD SP, $FFFE\nLD BC, $1234\nPUSH BC\nPOP DE\nHALT",
    "DE=$1234, SP=$FFFE.",
)
add(
    "EX",
    load,
    "Qiymatlarni almashtirish",
    ["EX DE,HL", "EX AF,AF'", "EX (SP),HL|IX|IY"],
    "Ikki operand qiymatini o‘zaro almashtiradi. (SP) shaklida stack tepasidagi so‘z bilan almashadi; SP saqlanadi.",
    "EX AF,AF′ asosiy va muqobil F ni almashtiradi; boshqa shakllarda o‘zgarmaydi.",
    "LD DE, $1234\nLD HL, $ABCD\nEX DE, HL\nHALT",
    "DE=$ABCD, HL=$1234.",
)
add(
    "EXX",
    load,
    "Muqobil registrlarga almashish",
    ["EXX"],
    "BC, DE, HL juftliklarini BC′, DE′, HL′ bilan bir vaqtda almashtiradi. AF uchun EX AF,AF′ ishlatiladi.",
    "O‘zgarmaydi.",
    "LD BC, $1234\nLD DE, $5678\nEXX\nHALT",
    "Boshlang‘ich muqobil registrlar nol bo‘lsa: BC′=$1234, DE′=$5678; BC=DE=0.",
)
for (const [name, title, operation, example, result] of [
    [
        "ADD",
        "Qo‘shish",
        "A ga operandni qo‘shadi; 16-bit shaklida registr juftliklarini qo‘shadi.",
        "LD A, 250\nADD A, 10\nHALT",
        "A=4, C=1: 8-bit chegaradan oshgan qism carry ga o‘tadi.",
    ],
    [
        "ADC",
        "Carry bilan qo‘shish",
        "A yoki HL ga operand va C flagini qo‘shadi. Ko‘p baytli sonlar uchun qulay.",
        "LD A, 10\nSCF\nADC A, 5\nHALT",
        "A=16 (10+5+1).",
    ],
    ["SUB", "Ayirish", "A dan operandni ayiradi va natijani A ga yozadi.", "LD A, 10\nSUB 3\nHALT", "A=7, N=1, C=0."],
    [
        "SBC",
        "Carry bilan ayirish",
        "A yoki HL dan operand va C flagini ayiradi. C oldingi qarz (borrow) sifatida ishlaydi.",
        "LD A, 10\nSCF\nSBC A, 3\nHALT",
        "A=6 (10−3−1).",
    ],
] as const)
    add(
        name,
        math,
        title,
        name === "ADD"
            ? ["ADD A,r|n|(HL)|(IX|IY+d)", "ADD HL,BC|DE|HL|SP", "ADD IX,BC|DE|IX|SP / ADD IY,BC|DE|IY|SP"]
            : name === "ADC" || name === "SBC"
              ? [`${name} A,r|n|(HL)|(IX|IY+d)`, `${name} HL,BC|DE|HL|SP`]
              : ["SUB r|n|(HL)|(IX|IY+d)"],
        operation,
        name === "ADD"
            ? "8-bit: S,Z,H,P/V,N=0,C. ADD HL/IX/IY: H,N=0,C; S,Z,P/V saqlanadi."
            : `${name === "SUB" || name === "SBC" ? "N=1" : "N=0"}; S,Z,H,P/V,C natijaga ko‘ra yangilanadi. P/V — signed overflow.`,
        example,
        result,
        "IX/IY+d operandida d −128…127 oralig‘ida bo‘lishi kerak.",
    )
for (const [name, title, sign] of [
    ["INC", "Birga oshirish", 1],
    ["DEC", "Birga kamaytirish", -1],
] as const)
    add(
        name,
        math,
        title,
        [`${name} r|(HL)|(IX|IY+d)`, `${name} BC|DE|HL|SP|IX|IY`],
        `Operandni ${sign === 1 ? "1 ga oshiradi" : "1 ga kamaytiradi"}. Chegarada qiymat 8 yoki 16 bitga o‘raladi.`,
        `8-bit: S,Z,H,P/V yangilanadi; N=${sign === 1 ? "0" : "1"}; C saqlanadi. 16-bit: flaglar o‘zgarmaydi.`,
        `LD A, ${sign === 1 ? "127" : "0"}\n${name} A\nHALT`,
        sign === 1 ? "A=$80; P/V=1, chunki +127 dan signed chegarasi oshdi." : "A=$FF; N=1. Carry o‘zgarmaydi.",
        "Indeksli operand namunasi: (IX+2) yoki (IY-1).",
    )
for (const [name, title, desc, operand, result] of [
    ["AND", "Bit bo‘yicha VA", "Ikkala bit ham 1 bo‘lsa natija biti 1 bo‘ladi. Maska ajratishda ishlatiladi.", "$0F", "A=$03"],
    ["OR", "Bit bo‘yicha YOKI", "Kamida bitta bit 1 bo‘lsa natija biti 1 bo‘ladi. Bitlarni yoqish uchun qulay.", "$0F", "A=$3F"],
    ["XOR", "Bit bo‘yicha istisnoli YOKI", "Ikki bit farqli bo‘lsa natija biti 1 bo‘ladi. XOR A registrni nolga aylantiradi.", "$0F", "A=$3C"],
] as const)
    add(
        name,
        math,
        title,
        [`${name} r|n|(HL)|(IX|IY+d)`],
        desc,
        `S,Z va P/V (juft parity) natijaga ko‘ra; C=N=0; H=${name === "AND" ? 1 : 0}.`,
        `LD A, $33\n${name} ${operand}\nHALT`,
        `${result}.`,
        "Indeksli operand namunasi: (IX+2) yoki (IY-1).",
    )
add(
    "CP",
    math,
    "O‘zgartirmasdan taqqoslash",
    ["CP r|n|(HL)|(IX|IY+d)"],
    "A − operand hisobiga ko‘ra flaglarni o‘rnatadi, lekin A qiymatini saqlaydi. Z=1 bo‘lsa teng; unsigned A<operand bo‘lsa C=1.",
    "S,Z,H,P/V,C ayirishga ko‘ra; N=1.",
    "LD A, 5\nCP 5\nHALT",
    "A=5 saqlanadi, Z=1 va C=0.",
    "Indeksli operand namunasi: (IX+2) yoki (IY-1).",
)
add(
    "NEG",
    math,
    "Ishorani teskarilash",
    ["NEG"],
    "A ni 0−A natijasiga almashtiradi; two’s complement manfiy qiymatini hosil qiladi.",
    "S,Z,H,C natijaga ko‘ra; N=1; A oldin $80 bo‘lsa P/V=1.",
    "LD A, 5\nNEG\nHALT",
    "A=$FB (−5), C=1.",
)
add(
    "DAA",
    math,
    "BCD natijani tuzatish",
    ["DAA"],
    "ADD/ADC yoki SUB/SBC dan keyin A ni packed BCD formatiga moslaydi. Oldingi N,H,C flaglaridan foydalanadi.",
    "S,Z,H,P/V,C yangilanadi; N saqlanadi.",
    "LD A, $09\nADD A, $01\nDAA\nHALT",
    "Oddiy qo‘shishdagi $0A BCD shaklidagi $10 ga aylanadi.",
)
add(
    "CPL",
    math,
    "A bitlarini teskarilash",
    ["CPL"],
    "A ning har bir bitini invert qiladi: 0→1, 1→0.",
    "H=N=1; S,Z,P/V,C saqlanadi.",
    "LD A, $0F\nCPL\nHALT",
    "A=$F0.",
)
add(
    "SCF",
    math,
    "Carry ni o‘rnatish",
    ["SCF"],
    "C flagini 1 qiladi.",
    "C=1, H=N=0; S,Z,P/V saqlanadi.",
    "XOR A\nSCF\nHALT",
    "A=0, C=1; XOR A o‘rnatgan Z=1 saqlanadi.",
)
add(
    "CCF",
    math,
    "Carry ni almashtirish",
    ["CCF"],
    "C=0 bo‘lsa 1, C=1 bo‘lsa 0 qiladi.",
    "H=oldingi C, C=teskari C, N=0; S,Z,P/V saqlanadi.",
    "SCF\nCCF\nHALT",
    "C=0 va H=1.",
)
for (const [name, title, left, through, acc] of [
    ["RLC", "Chapga doiraviy aylantirish", true, false, false],
    ["RLCA", "A ni chapga doiraviy aylantirish", true, false, true],
    ["RRC", "O‘ngga doiraviy aylantirish", false, false, false],
    ["RRCA", "A ni o‘ngga doiraviy aylantirish", false, false, true],
    ["RL", "Carry orqali chapga aylantirish", true, true, false],
    ["RLA", "A ni carry orqali chapga aylantirish", true, true, true],
    ["RR", "Carry orqali o‘ngga aylantirish", false, true, false],
    ["RRA", "A ni carry orqali o‘ngga aylantirish", false, true, true],
] as const)
    add(
        name,
        rotate,
        title,
        [acc ? name : `${name} r|(HL)|(IX|IY+d)`],
        `${left ? "7-bit" : "0-bit"} C ga chiqadi. ${left ? "0-bitga" : "7-bitga"} ${through ? "oldingi C" : left ? "oldingi 7-bit" : "oldingi 0-bit"} kiradi. ${acc ? "Faqat A registri ustida ishlaydi." : "Operand joyida yangilanadi."}`,
        acc ? "C=chiqqan bit, H=N=0; S,Z,P/V saqlanadi." : "S,Z,P/V natijaga ko‘ra, C=chiqqan bit; H=N=0.",
        `LD A, $81\nAND A\n${name}${acc ? "" : " A"}\nHALT`,
        `${through ? (left ? "A=$02" : "A=$40") : left ? "A=$03" : "A=$C0"}, C=1. AND A oldingi carry ni 0 qiladi.`,
        acc ? undefined : "Indeksli operand namunasi: (IX+2) yoki (IY-1).",
    )
for (const [name, title, desc, result] of [
    ["SLA", "Arifmetik chapga siljitish", "7-bit carry ga chiqadi, o‘ngdan 0 kiradi.", "A=$82, C=1"],
    ["SRA", "Ishorani saqlab o‘ngga siljitish", "0-bit carry ga chiqadi, 7-bit o‘zini saqlaydi. Signed sonning ishorasi saqlanadi.", "A=$E0, C=1"],
    ["SRL", "Mantiqiy o‘ngga siljitish", "0-bit carry ga chiqadi, chapdan 0 kiradi.", "A=$60, C=1"],
    [
        "SLL",
        "Chapga siljitish, pastga 1 kiritish",
        "7-bit carry ga chiqadi, 0-bitga 1 kiradi. Bu hujjatlashtirilmagan Z80 amali (SL1 deb ham ataladi).",
        "A=$83, C=1",
    ],
] as const)
    add(
        name,
        rotate,
        title,
        [`${name} r|(HL)|(IX|IY+d)`],
        desc,
        "S,Z,P/V natijaga ko‘ra; C=chiqqan bit; H=N=0.",
        `LD A, $C1\n${name} A\nHALT`,
        `${result}.`,
        "SLL r/(HL)/(IX+d)/(IY+d) assembler tomonidan qo‘llanadi.",
    )
add(
    "RLD",
    rotate,
    "Nibblelarni chapga aylantirish",
    ["RLD"],
    "A ning pastki 4 biti, (HL) ning yuqori va pastki 4 biti o‘rtasida aylantiradi: A past ← xotira yuqori; xotira yuqori ← xotira past; xotira past ← A past. A yuqori qismi saqlanadi.",
    "S,Z,P/V A ga ko‘ra; H=N=0; C saqlanadi.",
    "LD HL, $8000\nLD (HL), $34\nLD A, $12\nRLD\nHALT",
    "A=$13 va [$8000]=$42.",
)
add(
    "RRD",
    rotate,
    "Nibblelarni o‘ngga aylantirish",
    ["RRD"],
    "A past ← xotira past; xotira past ← xotira yuqori; xotira yuqori ← A past. A ning yuqori 4 biti saqlanadi.",
    "S,Z,P/V A ga ko‘ra; H=N=0; C saqlanadi.",
    "LD HL, $8000\nLD (HL), $34\nLD A, $12\nRRD\nHALT",
    "A=$14 va [$8000]=$23.",
)
for (const [name, title, desc, result] of [
    ["BIT", "Bitni tekshirish", "Ko‘rsatilgan bitni o‘zgartirmasdan tekshiradi. Z=1 bitning 0 ekanini bildiradi.", "A=$08 saqlanadi, Z=0"],
    ["SET", "Bitni yoqish", "Ko‘rsatilgan bitni 1 qiladi. Boshqa bitlarni saqlaydi.", "A=$08"],
    ["RES", "Bitni o‘chirish", "Ko‘rsatilgan bitni 0 qiladi. Boshqa bitlarni saqlaydi.", "A=$00"],
] as const)
    add(
        name,
        bits,
        title,
        [`${name} b,r|(HL)|(IX|IY+d)`],
        `${desc} b=0…7; 0 — eng past bit.`,
        name === "BIT" ? "Z=bit nolmi, P/V=Z, H=1, N=0; S 7-bit tekshirilganda uning qiymatini oladi; C saqlanadi." : "O‘zgarmaydi.",
        `LD A, ${name === "SET" ? "0" : "$08"}\n${name} 3, A\nHALT`,
        `${result}.`,
        "Indeksli operand namunasi: (IX+2) yoki (IY-1).",
    )
add(
    "JP",
    flow,
    "Absolyut o‘tish",
    ["JP nn / JP cc,nn", "JP (HL|IX|IY)"],
    "PC ni berilgan manzilga o‘tkazadi. Shartli shakli cc bajarilganda o‘tadi. JP (HL) xotiradagi so‘zga emas, HL qiymatidagi manzilga o‘tadi.",
    "O‘zgarmaydi.",
    "LD A, 1\nJP done\nLD A, 2\ndone:\nHALT",
    "A=1; LD A,2 tashlab o‘tiladi.",
)
add(
    "JR",
    flow,
    "Nisbiy o‘tish",
    ["JR label / JR NZ|Z|NC|C,label"],
    "Keyingi buyruq manziliga signed 8-bit siljish qo‘shadi. Assembler labelgacha masofani hisoblaydi: −128…127 bayt.",
    "O‘zgarmaydi.",
    "XOR A\nJR Z, zero\nINC A\nzero:\nHALT",
    "A=0. Z=1 sababli INC A bajarilmaydi.",
)
add(
    "DJNZ",
    flow,
    "Hisoblagich bilan sikl",
    ["DJNZ label"],
    "B ni 1 ga kamaytiradi. B nol bo‘lmasa nisbiy manzilga qaytadi. B boshlanishida 0 bo‘lsa 256 marta takrorlanadi.",
    "O‘zgarmaydi.",
    "LD B, 3\nXOR A\nloop:\nINC A\nDJNZ loop\nHALT",
    "A=3, B=0.",
)
add(
    "CALL",
    flow,
    "Podprogrammani chaqirish",
    ["CALL nn / CALL cc,nn"],
    "Keyingi buyruq manzilini stackka saqlab, podprogramma manziliga o‘tadi. RET shu manzilga qaytaradi.",
    "O‘zgarmaydi.",
    "LD SP, $FFFE\nLD A, 1\nCALL twice\nHALT\ntwice:\nADD A, A\nRET",
    "A=2, RET dan keyin SP=$FFFE.",
)
add(
    "RET",
    flow,
    "Podprogrammadan qaytish",
    ["RET / RET cc"],
    "Stack tepasidagi so‘zni PC ga oladi va SP ni 2 ga oshiradi. Shartli shakli faqat cc bajarilganda qaytadi.",
    "O‘zgarmaydi.",
    "LD SP, $FFFE\nCALL work\nHALT\nwork:\nLD A, 7\nRET",
    "A=7; dastur CALL dan keyingi HALT ga qaytadi.",
)
add(
    "RST",
    flow,
    "Qisqa vektor chaqiruvi",
    ["RST $00|$08|$10|$18|$20|$28|$30|$38"],
    "CALL ga o‘xshab qaytish manzilini stackka saqlaydi va sakkizta qat’iy vektordan biriga o‘tadi.",
    "O‘zgarmaydi.",
    "ORG $0000\nJP start\nORG $0008\nINC A\nRET\nORG $0100\nstart:\nLD SP, $FFFE\nXOR A\nRST $08\nHALT",
    "A=1, RST $08 orqali vektordagi INC A bajarildi.",
)
for (const [name, dec, repeat, compare] of [
    ["LDI", false, false, false],
    ["LDIR", false, true, false],
    ["LDD", true, false, false],
    ["LDDR", true, true, false],
    ["CPI", false, false, true],
    ["CPIR", false, true, true],
    ["CPD", true, false, true],
    ["CPDR", true, true, true],
] as const)
    add(
        name,
        block,
        `${compare ? "Blokni taqqoslash" : "Blokni ko‘chirish"}${repeat ? " — takroriy" : ""}${dec ? " — orqaga" : ""}`,
        [name],
        `${compare ? "A ni (HL) bilan taqqoslaydi; A saqlanadi." : "(HL) baytini (DE) ga ko‘chiradi."} HL${compare ? "" : " va DE"} ${dec ? "1 ga kamayadi" : "1 ga oshadi"}, BC 1 ga kamayadi. ${repeat ? (compare ? "BC=0 yoki tenglik (Z=1) bo‘lguncha takrorlaydi." : "BC=0 bo‘lguncha takrorlaydi.") : "Faqat bitta bayt bilan ishlaydi."}`,
        compare ? "S,Z,H ayirishga ko‘ra, N=1, P/V=(BC≠0); C saqlanadi." : "H=N=0, P/V=(BC≠0); S,Z,C saqlanadi.",
        `LD HL, $8000\nLD (HL), $2A\n${compare ? "LD A, $2A" : "LD DE, $8100"}\nLD BC, 1\n${name}\nHALT`,
        `${compare ? "Z=1: A bilan xotira teng." : "[$8100]=$2A."} BC=0; HL=$${dec ? "7FFF" : "8001"}.`,
        "Takroriy shaklda BC dastlab 0 bo‘lsa 65536 ta amal bajarilishi mumkin. Debug Step takrorlashning bitta iteratsiyasini bajaradi.",
    )
add(
    "IN",
    port,
    "Portdan o‘qish",
    ["IN A,(n)", "IN r,(C)"],
    "Tashqi I/O portdan bir bayt o‘qiydi. (C) shaklida 16-bit port manzili BC; (n) shaklida yuqori bayt A, pastki bayt n.",
    "IN A,(n): o‘zgarmaydi. IN r,(C): S,Z,P/V natijaga ko‘ra, H=N=0; C saqlanadi.",
    "LD BC, $0001\nIN A, (C)\nHALT",
    "Bu misolda $0001 kirish porti $00 qaytaradi; A=0. KBD-1: $03 status (bit 0=READY), $02 navbatdan keyingi ASCII bayt; SG-1 ovoz registrlari: $10…$13. Namunalar → Keyboard echo dasturi IN bilan o‘qilgan belgilarni terminalga chiqaradi. Amal I/O oynasida yoziladi.",
)
add(
    "OUT",
    port,
    "Portga yozish",
    ["OUT (n),A", "OUT (C),r"],
    "Bir baytni I/O portga yuboradi. (C) shaklida port manzili BC; (n) shaklida yuqori bayt A.",
    "O‘zgarmaydi.",
    "LD BC, $0001\nLD A, $41\nOUT (C), A\nHALT",
    "Text terminalda A belgisi chiqadi; I/O oynasida $0001 portga $41 yozuvi ko‘rinadi.",
    "Terminal porti $01 (pastki bayt). ASCII / Latin-1 baytlari belgiga aylanadi. 10 — yangi satr, 13 — satr boshi, 8 — backspace, 9 — tab, 12 — ekranni tozalash. To‘liq dastur uchun Terminal namunasi tugmasini bosing. SG-1 ovoz generatori $10…$13 portlariga ulanadi; Ovoz namunasi tugmasi 440 Hz dasturini yuklaydi.",
)
for (const [name, input, dec, repeat] of [
    ["INI", true, false, false],
    ["INIR", true, false, true],
    ["IND", true, true, false],
    ["INDR", true, true, true],
    ["OUTI", false, false, false],
    ["OTIR", false, false, true],
    ["OUTD", false, true, false],
    ["OTDR", false, true, true],
] as const)
    add(
        name,
        port,
        `${input ? "Portdan xotiraga" : "Xotiradan portga"}${dec ? " — orqaga" : ""}${repeat ? " — takroriy" : ""}`,
        [name],
        `${input ? "BC portidan bir baytni (HL) ga oladi, so‘ng B ni kamaytiradi." : "B ni kamaytirib, (HL) baytini yangilangan BC portiga yuboradi."} HL ${dec ? "1 ga kamayadi" : "1 ga oshadi"}. ${repeat ? "B=0 bo‘lguncha takrorlaydi." : "Bir marta bajariladi."}`,
        "Z yangi B nol bo‘lsa 1; S yangi B ga bog‘liq. Qolgan flaglar uchun oddiy arifmetik qoida ishlatmang; blok I/O maxsus flag qoidalariga ega.",
        `LD HL, $8000\nLD (HL), $41\nLD BC, $0101\n${name}\nHALT`,
        `${input ? "[$8000]=$00 (simulator kirishi)." : "I/O ga $41 yuboriladi."} B=0, HL=$${dec ? "7FFF" : "8001"}.`,
        "B dastlab 0 bo‘lsa takroriy buyruq 256 bayt ishlaydi. Step bitta iteratsiyani bajaradi.",
    )
add(
    "NOP",
    control,
    "Amalsiz buyruq",
    ["NOP"],
    "Registr va xotirani o‘zgartirmaydi. PC keyingi buyruqqa o‘tadi, R va sikl hisoblagichi yangilanadi.",
    "O‘zgarmaydi.",
    "NOP\nHALT",
    "NOP 4 T-state sarflaydi.",
)
add(
    "HALT",
    control,
    "CPU ni kutish holatiga o‘tkazish",
    ["HALT"],
    "CPU ni interrupt yoki resetgacha HALT holatiga o‘tkazadi. Simulator HALT=1 ko‘rsatadi va M1/refresh sikllarini davom ettiradi. Clockni Pause bilan to‘xtating.",
    "O‘zgarmaydi.",
    "LD A, 5\nHALT\nINC A",
    "A=5; INC A bajarilmaydi. Qayta boshlash uchun Reset; Run HALT refreshini davom ettiradi.",
    "Bus paneldagi NMI HALT dan chiqaradi; Reset dasturni boshidan boshlaydi.",
)
add(
    "DI",
    control,
    "Interruptlarni o‘chirish",
    ["DI"],
    "Maskalanadigan interruptlarni o‘chiradi: IFF1=IFF2=0. NMI ga ta’sir qilmaydi.",
    "O‘zgarmaydi.",
    "DI\nHALT",
    "IFF1=0 va IFF2=0.",
)
add(
    "EI",
    control,
    "Interruptlarni yoqish",
    ["EI"],
    "Maskalanadigan interruptlarni yoqadi. Interrupt qabul qilish EI dan keyingi bitta buyruq tugaguncha kechiktiriladi.",
    "O‘zgarmaydi.",
    "EI\nNOP\nHALT",
    "NOP dan keyin IFF1=IFF2=1.",
    "IFF1/IFF2 darhol o‘rnatiladi; interrupt qabul qilish keyingi buyruq tugaguncha kechiktiriladi. EI kutish belgisi debuggerda ko‘rinadi.",
)
add(
    "IM",
    control,
    "Interrupt rejimini tanlash",
    ["IM 0 / IM 1 / IM 2"],
    "IM 0: tashqi qurilma buyruq beradi. IM 1: $0038 vektoriga o‘tadi. IM 2: I va tashqi vektor bilan xotiradagi 16-bit handler manzilini oladi. IM o‘zi interruptlarni yoqmaydi.",
    "O‘zgarmaydi.",
    "LD A, $80\nLD I, A\nIM 2\nHALT",
    "I=$80 va IM=2. Bus paneldagi NMI tugmasi IM rejimidan mustaqil.",
)
add(
    "RETI",
    control,
    "Interrupt handleridan qaytish",
    ["RETI"],
    "Stackdan qaytish manzilini PC ga oladi. Z80 periferiyalari uchun interrupt xizmati tugaganini bildiruvchi maxsus opcode.",
    "O‘zgarmaydi.",
    "LD SP, $FFFE\nCALL handler\nHALT\nhandler:\nRETI",
    "Misol stack orqali qaytishni namoyish qiladi. Haqiqiy interrupt yuborilmagan.",
    "Periferiyalar bu simulatorda modellashtirilmagan.",
)
add(
    "RETN",
    control,
    "NMI handleridan qaytish",
    ["RETN"],
    "Stackdagi manzilga qaytadi va IFF1 ni IFF2 dan tiklaydi. NMI dan qaytishda ishlatiladi.",
    "O‘zgarmaydi.",
    "LD SP, $FFFE\nCALL handler\nHALT\nhandler:\nRETN",
    "CALL yordamida qaytish sinovi; SP=$FFFE. IFF1=IFF2.",
    "Bu qisqa misol NMI hodisasini yaratmaydi. NMI tugmasi bilan sinash uchun Examples → NMI interrupt → 51–54 darslarini yuklang.",
)
export const instructions: readonly Instruction[] = items
export const instructionGroups = [load, math, rotate, bits, flow, block, port, control]
