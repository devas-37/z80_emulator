; Basic: registers, arithmetic and flags. Result: A=42, BC=$1234.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld a,40                 ; A ga 40 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        add a,2                 ; A ga operandni qo‘shamiz; natija va arifmetik flaglar yangilanadi.
        ld bc,$1234             ; BC ga $1234 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld de,$5678             ; DE ga $5678 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld hl,$4000             ; HL ga $4000 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld (hl),a               ; A qiymatini (HL) orqali ko‘rsatilgan xotiraga yozamiz.
        cp 42                   ; A ni operand bilan solishtiramiz; A o‘zgarmaydi, flaglar yangilanadi.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
