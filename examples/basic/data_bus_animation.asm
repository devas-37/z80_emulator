; Data bus: D0 -> D7, so‘ng FF, 00, 55, AA; animatsiya doim takrorlanadi.
; OUT siklida /IORQ va /WR LOW: tashqi 8-bit latch bilan LED’larni kuzating.
; Oddiy data bus’da opcode va boshqa xotira sikllari ham ko‘rinadi.
; 400 kHz CPU’da har naqsh ~0.13 s; DELAY_TICKS bilan tezlikni o‘zgartiring.
DELAY_TICKS: equ 2048          ; 26 T * 2048 / 400000 = ~0.133 sekund.
DATA_PORT: equ $0070           ; Tashqi latch uchun I/O port adresi.
        org $0000             ; Upload’dan keyingi RESET shu adresdan boshlaydi.
        di                    ; Test davomida maskalanadigan interrupt’larni o‘chirish.
        ld sp,$7ffe           ; 32 KiB RAM ichida stack; CALL/PUSH uchun kerak.
        ld bc,DATA_PORT       ; OUT (C),A to‘liq $0070 portini o‘zgartirmay ishlatadi.
animation:                    ; Naqshlar jadvalini boshidan boshlash.
        ld hl,patterns        ; Navbatdagi data baytiga pointer.
        ld e,12               ; Sakkizta yuruvchi bit va to‘rtta umumiy naqsh.
next_pattern:                 ; Bitta naqshni yuborish va ushlab turish oralig‘i.
        ld a,(hl)             ; Jadvaldagi data qiymatini olish.
        out (c),a             ; Qiymatni data bus orqali tashqi latch’ga chiqarish.
        ld ($4000),a          ; Emulator Memory oynasida oxirgi naqshni ko‘rsatish.
        call delay            ; Latch’da qiymat turgan paytda kutish.
        inc hl                ; Keyingi naqshga o‘tish.
        dec e                 ; Qolgan naqshlar sonini kamaytirish.
        jr nz,next_pattern    ; O‘n ikkita naqsh tugamaguncha davom etish.
        jr animation          ; HALT qilmasdan animatsiyani qayta boshlash.
delay:                        ; BC, HL, tashqi E va yuborilgan A ni saqlaydi.
        push af               ; A va flaglarni saqlash.
        push de               ; Naqshlar hisoblagichini saqlash.
        ld de,DELAY_TICKS     ; Kutish davomiyligi hisoblagichi.
wait_loop:                    ; Har takror ~26 T-state.
        dec de                ; Hisoblagichni kamaytirish.
        ld a,d                ; Yuqori baytni tekshirishga tayyorlash.
        or e                  ; DE nol bo‘lsa Z flagini o‘rnatish.
        jr nz,wait_loop       ; Hisoblagich tugaguncha kutish.
        pop de                ; Tashqi naqshlar hisoblagichini qaytarish.
        pop af                ; Chiqarilgan data qiymatini qaytarish.
        ret                   ; Animatsiya sikliga qaytish.
patterns:                     ; Bitlar QA/D0 dan QH/D7 ga yuradi.
        db $01,$02,$04,$08,$10,$20,$40,$80 ; Har safar bitta bit HIGH.
        db $ff,$00,$55,$aa     ; Hammasi HIGH, LOW, juft va toq bitlar.
