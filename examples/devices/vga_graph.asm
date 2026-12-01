; VGA Graph: fill the Mono1 framebuffer with stripes.
; Select Graph mode in the automatically opened VGA window.
GRAPH_VRAM: equ $8000           ; Mono1 grafik bufer adresi; Settings’dan olinadi.
GRAPH_ROW_BYTES: equ 40         ; Satr stride’i: ceil(width/8) bayt; Settings’dan olinadi.
GRAPH_ROWS: equ 200             ; Grafik satrlar soni; Settings’dan olinadi.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        ld hl,GRAPH_VRAM        ; HL ni video buferning boshlanish adresiga qo‘yamiz.
        ld de,GRAPH_ROWS        ; DE ga GRAPH_ROWS o‘lchamini loop hisoblagichi sifatida yuklaymiz.
row:                            ; Navbatdagi grafik satrni tayyorlash nuqtasi.
        ld b,GRAPH_ROW_BYTES    ; B ga GRAPH_ROW_BYTES o‘lchamini loop hisoblagichi sifatida yuklaymiz.
        ld a,e                  ; E baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        and 8                   ; AND maskasi bilan faqat kerakli bitlarni ajratamiz; nol natija Z flagini yoqadi.
        jr z,dark               ; Z=1 (natija nol) bo‘lsa dark label’iga o‘tamiz.
        ld a,$aa                ; A ga $AA qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        jr fill                 ; Shartsiz fill label’iga o‘tamiz.
dark:                           ; Muqobil satr naqshini tanlash tarmog‘i.
        ld a,$55                ; A ga $55 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
fill:                           ; Navbatdagi xotira baytini yozish nuqtasi.
        ld (hl),a               ; A qiymatini (HL) orqali ko‘rsatilgan xotiraga yozamiz.
        inc hl                  ; HL qiymatini bittaga oshiramiz.
        djnz fill               ; B ni kamaytiramiz; B nol bo‘lmasa fill label’iga qaytamiz.
        dec de                  ; DE qiymatini bittaga kamaytiramiz.
        ld a,d                  ; D baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        or e                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        jr nz,row               ; Z=0 (natija nol emas) bo‘lsa row label’iga o‘tamiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
