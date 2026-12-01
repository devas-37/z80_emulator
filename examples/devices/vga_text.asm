; VGA Text: clear the screen and print a message in the first row.
; Select Text mode in the automatically opened VGA window.
TEXT_VRAM: equ $8000            ; VGA text bufer adresi; Settings’dan olinadi.
TEXT_CELLS: equ 2000            ; VGA text kataklari soni; har katak belgi va atributdan iborat.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld hl,TEXT_VRAM         ; HL ni video buferning boshlanish adresiga qo‘yamiz.
        ld bc,TEXT_CELLS        ; BC ga TEXT_CELLS o‘lchamini loop hisoblagichi sifatida yuklaymiz.
clear:                          ; Navbatdagi text katagini tozalash loop’i.
        ld (hl),32              ; 32 qiymatini (HL) orqali ko‘rsatilgan xotiraga yozamiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        ld (hl),$17             ; $17 qiymatini (HL) orqali ko‘rsatilgan xotiraga yozamiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        dec bc                  ; BC qiymatini bittaga kamaytiramiz.
        ld a,b                  ; B baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        or c                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        jr nz,clear             ; Z=0 (natija nol emas) bo‘lsa clear label’iga o‘tamiz.
        ld hl,message           ; HL ni ASCII matnning birinchi baytiga pointer qilamiz.
        ld de,TEXT_VRAM         ; DE ni video buferning boshlanish adresiga qo‘yamiz.
        ld bc,TEXT_CELLS        ; BC ga TEXT_CELLS o‘lchamini loop hisoblagichi sifatida yuklaymiz.
print:                          ; Navbatdagi belgini chiqarish loop’i.
        ld a,(hl)               ; (HL) ko‘rsatgan xotira baytini A ga o‘qiymiz.
        or a                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        jr z,done               ; Z=1 (natija nol) bo‘lsa done label’iga o‘tamiz.
        ld (de),a               ; A qiymatini (DE) orqali ko‘rsatilgan xotiraga yozamiz.
        inc de                  ; DE qiymatini bittaga oshiramiz.
        ld a,$1e                ; A ga $1E qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        ld (de),a               ; A qiymatini (DE) orqali ko‘rsatilgan xotiraga yozamiz.
        inc de                  ; DE qiymatini bittaga oshiramiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        dec bc                  ; BC qiymatini bittaga kamaytiramiz.
        ld a,b                  ; B baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        or c                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        jr nz,print             ; Z=0 (natija nol emas) bo‘lsa print label’iga o‘tamiz.
done:                           ; Chiqarish tugagach HALT qilish nuqtasi.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
message:                        ; Quyida ASCII matn baytlari joylashgan.
        db "HELLO FROM Z80!",0  ; ASCII matnni baytlar ko‘rinishida joylaymiz; bu instruktsiya emas.
