; Maqsad: byte, pointer va little-endian word saqlashni o‘rganish.
        org 0                 ; Dastur $0000 adresidan boshlanadi.
        ld a,$2a              ; A ga $2A, ya’ni 42 sonini yuklaymiz.
        ld ($4000),a          ; A baytini aniq $4000 adresiga yozamiz.
        ld hl,$4000           ; HL ni shu baytga pointer qilamiz.
        ld b,(hl)             ; HL ko‘rsatgan baytni B ga o‘qiymiz: B=$2A.
        inc hl                ; Pointer keyingi baytga o‘tadi: HL=$4001.
        inc a                 ; A ni bittaga oshiramiz: A=$2B.
        ld (hl),a             ; Yangi qiymatni $4001 ga yozamiz.
        ld de,$1234           ; DE ga 16-bit $1234 sonini olamiz.
        ld ($4002),de         ; Word little-endian: $4002=$34, $4003=$12.
        halt                  ; To‘xtaymiz; Memory’da $4000..$4003 ni kuzating.
