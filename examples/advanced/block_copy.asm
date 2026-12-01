; Advanced: LDIR copies 16 bytes to $4100. BC=0 when finished.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld hl,message           ; HL ni ASCII matnning birinchi baytiga pointer qilamiz.
        ld de,$4100             ; DE ga $4100 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld bc,16                ; BC ga 16 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ldir                    ; (HL) dan (DE) ga nusxalab HL/DE ni oshiramiz, BC=0 gacha takrorlaymiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
message:                        ; Quyida ASCII matn baytlari joylashgan.
        db "Z80 BLOCK COPY!!"   ; ASCII matnni baytlar ko‘rinishida joylaymiz; bu instruktsiya emas.
