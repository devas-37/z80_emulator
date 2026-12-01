; Maqsad: EXX va EX AF,AF' orqali asosiy/alternativ register banklarini almashtirish.
        org 0                 ; Kod boshlanishi.
        ld bc,$1234           ; Asosiy BC qiymati.
        ld de,$5678           ; Asosiy DE qiymati.
        ld hl,$9abc           ; Asosiy HL qiymati.
        ld a,$42              ; Asosiy A qiymati.
        scf                   ; Asosiy F ichida carry’ni 1 qilamiz.
        exx                   ; BC/DE/HL ni alternativ bank bilan almashtiramiz.
        ex af,af'             ; AF ni ham alternativ bank bilan almashtiramiz.
        ld bc,$abcd           ; Endi boshqa BC banki o‘zgaradi.
        ld de,$1111           ; Boshqa DE bankini to‘ldiramiz.
        ld hl,$2222           ; Boshqa HL bankini to‘ldiramiz.
        xor a                 ; Boshqa A=0, carry=0; asosiy AF saqlanib turibdi.
        ex af,af'             ; Asosiy A=$42 va carry=1 ni qaytaramiz.
        exx                   ; Asosiy BC/DE/HL ni qaytaramiz.
        ld ($4000),bc         ; Xotirada 34 12: asosiy BC o‘zgarmagan.
        ld ($4002),de         ; Xotirada 78 56: asosiy DE o‘zgarmagan.
        ld ($4004),hl         ; Xotirada BC 9A: asosiy HL o‘zgarmagan.
        ld ($4006),a          ; Xotirada 42: asosiy A ham saqlangan.
        halt                  ; Register panelida A=$42, carry=1 ni tekshiring.
