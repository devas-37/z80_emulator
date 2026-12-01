; Basic: DJNZ loop. Writes 1..16 to $4000..$400F.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld hl,$4000             ; HL ga $4000 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld b,16                 ; B ga 16 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld a,1                  ; A ga 1 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
fill:                           ; Navbatdagi xotira baytini yozish nuqtasi.
        ld (hl),a               ; A qiymatini (HL) orqali ko‘rsatilgan xotiraga yozamiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        inc a                   ; A qiymatini bittaga oshiramiz.
        djnz fill               ; B ni kamaytiramiz; B nol bo‘lmasa fill label’iga qaytamiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
