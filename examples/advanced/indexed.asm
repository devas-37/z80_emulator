; Advanced: IX/IY displacement, BIT, SET and RES.
; Result: [$4200]=$81, [$4201]=$80, A=$80, B=$81.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld ix,$4200             ; IX ga $4200 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld iy,$4201             ; IY ga $4201 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld (ix+0),$80           ; $80 qiymatini (IX+0) orqali ko‘rsatilgan xotiraga yozamiz.
        set 0,(ix+0)            ; 0 raqamli bitni 1 qilamiz; qolgan bitlar saqlanadi.
        ld a,(ix+0)             ; (IX+0) ko‘rsatgan xotira baytini A ga o‘qiymiz.
        ld (iy+0),a             ; A qiymatini (IY+0) orqali ko‘rsatilgan xotiraga yozamiz.
        res 0,(iy+0)            ; 0 raqamli bitni 0 qilamiz; qolgan bitlar saqlanadi.
        bit 7,(iy+0)            ; 7 raqamli bitni o‘zgartirmay tekshiramiz; bit 0 bo‘lsa Z=1.
        ld a,(iy+0)             ; (IY+0) ko‘rsatgan xotira baytini A ga o‘qiymiz.
        ld b,(ix+0)             ; (IX+0) ko‘rsatgan xotira baytini B ga o‘qiymiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
