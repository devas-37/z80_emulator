; Maqsad: 16-bit ADD/ADC bilan 32-bit $0001FFFF+$00020001 ni hisoblash.
        org 0                 ; Kod boshlanishi.
        ld hl,$ffff           ; Birinchi sonning pastki word’i.
        ld de,$0001           ; Ikkinchi sonning pastki word’i.
        add hl,de             ; $FFFF+$0001=$0000 va C=1 carry hosil bo‘ladi.
        ld ($4000),hl         ; Pastki word’ni saqlash carry flagini o‘zgartirmaydi.
        ld hl,$0001           ; Birinchi sonning yuqori word’i; LD carry’ni saqlaydi.
        ld de,$0002           ; Ikkinchi sonning yuqori word’i.
        adc hl,de             ; Yuqori natija: 1+2+C=4.
        ld ($4002),hl         ; Yuqori word’ni saqlaymiz: umumiy natija $00040000.
        halt                  ; Little-endian $4000..$4003: 00 00 04 00.
