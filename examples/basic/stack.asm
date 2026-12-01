; Basic: PUSH/POP and CALL/RET. Result: BC=$1234, A=42.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld sp,$7ffe             ; Stack pointer’ni $7FFE ga o‘rnatamiz; stack past adreslar tomon o‘sadi.
        ld bc,$1234             ; BC ga $1234 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        push bc                 ; BC word’ini stack’ka saqlaymiz; SP ikkiga kamayadi.
        ld bc,0                 ; BC ga 0 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        pop bc                  ; Stack’dan BC word’ini qaytaramiz; SP ikkiga oshadi.
        ld a,21                 ; A ga 21 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        call double             ; Qaytish adresini stack’ka saqlab, double subroutine’ini chaqiramiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
double:                         ; A qiymatini ikki baravar qiluvchi subroutine.
        add a,a                 ; A ga operandni qo‘shamiz; natija va arifmetik flaglar yangilanadi.
        ret                     ; Stack’dagi qaytish adresini olib, CALL’dan keyingi instruktsiyaga qaytamiz.
