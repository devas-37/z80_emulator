; LCD 16xn: clear the display, then print a message.
; The Examples window replaces these ports with current Settings values.
LCD_COMMAND: equ $0020          ; LCD command porti; Examples uni Settings’dagi portga moslaydi.
LCD_DATA: equ $0021             ; LCD data porti; Examples uni Settings’dagi portga moslaydi.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld bc,LCD_COMMAND       ; BC ga LCD_COMMAND portining to‘liq 16-bit adresini olamiz.
        ld a,$0f              ; Display ON, cursor ON, blink ON
        out (c),a               ; A baytini BC tanlagan to‘liq 16-bit I/O portga yuboramiz.
        ld a,1                  ; A ga 1 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        out (c),a               ; A baytini BC tanlagan to‘liq 16-bit I/O portga yuboramiz.
        ld hl,message           ; HL ni ASCII matnning birinchi baytiga pointer qilamiz.
print:                          ; Navbatdagi belgini chiqarish loop’i.
        ld a,(hl)               ; (HL) ko‘rsatgan xotira baytini A ga o‘qiymiz.
        or a                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        jr z,done               ; Z=1 (natija nol) bo‘lsa done label’iga o‘tamiz.
        ld bc,LCD_DATA          ; BC ga LCD_DATA portining to‘liq 16-bit adresini olamiz.
        out (c),a               ; A baytini BC tanlagan to‘liq 16-bit I/O portga yuboramiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        jr print                ; Shartsiz print label’iga o‘tamiz.
done:                           ; Chiqarish tugagach HALT qilish nuqtasi.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
message:                        ; Quyida ASCII matn baytlari joylashgan.
        db "HELLO Z80!",0       ; ASCII matnni baytlar ko‘rinishida joylaymiz; bu instruktsiya emas.
