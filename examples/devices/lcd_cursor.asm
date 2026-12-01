; Maqsad: LCD DDRAM adresi orqali birinchi satrdagi ikki joyga belgi yozish.
LCD_COMMAND: equ $0020        ; Examples bu portni joriy Settings bilan almashtiradi.
LCD_DATA: equ $0021           ; LCD ma’lumot porti ham Settings’dan olinadi.
        org 0                 ; Kod boshlanishi.
        ld bc,LCD_COMMAND     ; OUT (C),A to‘liq 16-bit portdan foydalanadi.
        ld a,1                ; LCD clear buyrug‘i.
        out (c),a             ; Ekranni tozalab, DDRAM adresini 0 qilamiz.
        ld a,$0f              ; Display, cursor va blink yoqilsin.
        out (c),a             ; Ko‘rinish rejimini o‘rnatamiz.
        ld bc,LCD_DATA        ; Belgi yozish uchun data portni tanlaymiz.
        ld a,'A'              ; Birinchi belgining ASCII kodi.
        out (c),a             ; A ni 0-ustunga yozamiz; adres 1 ga o‘tadi.
        ld bc,LCD_COMMAND     ; Cursor adresini berish uchun command portga qaytamiz.
        ld a,$85              ; $80 — adres buyrug‘i, $05 — 0-dan sanalgan ustun.
        out (c),a             ; Cursor’ni birinchi satrning 5-ustuniga ko‘chiramiz.
        ld bc,LCD_DATA        ; Ikkinchi belgini yozish uchun data port.
        ld a,'B'              ; Ikkinchi belgining ASCII kodi.
        out (c),a             ; B ni 5-ustunga yozamiz; adres endi 6.
        ld bc,LCD_COMMAND     ; LCD adresini qayta o‘qish uchun command port.
        in a,(c)              ; Emulator LCD adapteri joriy adres 6 ni qaytaradi.
        ld ($4000),a          ; Qayta o‘qilgan adresni RAM’da saqlaymiz.
        halt                  ; LCD’da A    B va $4000=6 ni kuzating.
