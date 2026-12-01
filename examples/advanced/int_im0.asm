; INT / IM 0: the INT button supplies opcode $FF = RST $38.
; Build -> Run until HALT -> INT -> Run. Repeat INT -> Run.
; Each accepted INT increments [$4000], then RETI returns to the HALT loop.
; Select Memory -> HL to watch the counter.
; AF and SP are preserved. DI blocks INT; EI enables it after the next instruction.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        jp start                ; Shartsiz start label’iga o‘tamiz.
        defs $0038-$,0          ; $0038 adresigacha nol baytlar bilan to‘ldirib, INT handler’iga joy ajratamiz.
irq:                            ; Interrupt handler’i shu adresdan boshlanadi.
        push af                 ; AF word’ini stack’ka saqlaymiz; SP ikkiga kamayadi.
        ld a,($4000)            ; ($4000) ko‘rsatgan xotira baytini A ga o‘qiymiz.
        inc a                   ; A qiymatini bittaga oshiramiz.
        ld ($4000),a            ; A qiymatini ($4000) orqali ko‘rsatilgan xotiraga yozamiz.
        pop af                  ; Stack’dan AF word’ini qaytaramiz; SP ikkiga oshadi.
        ei                      ; INT’ni yoqamiz; u keyingi instruktsiya bajarilgach qabul qilinadi.
        reti                    ; Interrupt’dan qaytamiz; saqlangan qaytish adresi stack’dan olinadi.
start:                          ; Boshlang‘ich sozlash kodi shu yerda boshlanadi.
        di                      ; Maskalanadigan INT interruptlarini o‘chiramiz; NMI bundan mustasno.
        ld sp,$7ffe             ; Stack pointer’ni $7FFE ga o‘rnatamiz; stack past adreslar tomon o‘sadi.
        xor a                   ; A ni o‘zi bilan XOR qilib, A=0 va Z=1 hosil qilamiz.
        ld ($4000),a            ; A qiymatini ($4000) orqali ko‘rsatilgan xotiraga yozamiz.
        im 0                    ; Interrupt mode 0 ni tanlaymiz; INT handler adresi shu rejimga bog‘liq.
        ld hl,$4000             ; HL ga $4000 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ei                      ; INT’ni yoqamiz; u keyingi instruktsiya bajarilgach qabul qilinadi.
wait:                           ; Interrupt kelguncha HALT qiladigan asosiy loop.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
        jr wait                 ; Shartsiz wait label’iga o‘tamiz.
