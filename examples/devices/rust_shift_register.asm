; Custom plugins dropdown: open rust-shift-register in its own GPUI window.
; Shift $A5 (10100101) MSB first into the eight LEDs at the top.
; OUT $10 bit 0 = SER, OUT $11 bit 0 = CLK, OUT $12 = clear.
; Shift occurs on CLK 0 -> 1. IN $10 returns Q7..Q0.
        ORG $0000               ; Dastur boshlanish adresini $0000 deb belgilaymiz.
        XOR A                   ; A ni o‘zi bilan XOR qilib, A=0 va Z=1 hosil qilamiz.
        OUT ($11), A            ; A bit 0 ni CLK ga beramiz; faqat 0→1 o‘tishda shift bo‘ladi.
        OUT ($12), A            ; Shift register bitlarini clear qilamiz; SER/CLK saqlanadi.
        LD D, $A5               ; D ga $A5 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
        LD B, 8                 ; B ga 8 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
next_bit:                       ; Navbatdagi serial bitni yuborish nuqtasi.
        LD A, D                 ; D baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        RLCA                    ; A ni chapga aylantiramiz; eski bit 7 ham bit 0 ga, ham carry’ga o‘tadi.
        LD D, A                 ; A dagi aylantirilgan bit naqshini keyingi iteratsiya uchun D da saqlaymiz.
        AND 1                   ; AND maskasi bilan faqat kerakli bitlarni ajratamiz; nol natija Z flagini yoqadi.
        OUT ($10), A            ; A bit 0 ni shift register SER kirishiga yuboramiz.
        XOR A                   ; A ni o‘zi bilan XOR qilib, A=0 va Z=1 hosil qilamiz.
        OUT ($11), A            ; A bit 0 ni CLK ga beramiz; faqat 0→1 o‘tishda shift bo‘ladi.
        INC A                   ; A qiymatini bittaga oshiramiz.
        OUT ($11), A            ; A bit 0 ni CLK ga beramiz; faqat 0→1 o‘tishda shift bo‘ladi.
        CALL delay              ; Qaytish adresini stack’ka saqlab, delay subroutine’ini chaqiramiz.
        DJNZ next_bit           ; B ni kamaytiramiz; B nol bo‘lmasa next_bit label’iga qaytamiz.
        IN A, ($10)             ; Tanlangan portdan A ga bitta bayt o‘qiymiz.
        LD ($4000), A       ; $A5: LED pattern 1 0 1 0 0 1 0 1
        HALT                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.

delay:                          ; LED’larni ko‘rish uchun kechikish subroutine’i.
        PUSH BC                 ; BC word’ini stack’ka saqlaymiz; SP ikkiga kamayadi.
        LD BC, 2000             ; BC ga 2000 qiymatini yuklaymiz; LD flaglarni o‘zgartirmaydi.
wait_loop:                      ; Kutish hisoblagichi kamaytiriladigan loop.
        DEC BC                  ; BC qiymatini bittaga kamaytiramiz.
        LD A, B                 ; B baytini tekshirish yoki yuborish uchun A ga nusxalaymiz.
        OR C                    ; A bilan shu baytni OR qilamiz; natija nol bo‘lsa Z=1 bo‘ladi.
        JR NZ, wait_loop        ; Z=0 (natija nol emas) bo‘lsa  wait_loop label’iga o‘tamiz.
        POP BC                  ; Stack’dan BC word’ini qaytaramiz; SP ikkiga oshadi.
        RET                     ; Stack’dagi qaytish adresini olib, CALL’dan keyingi instruktsiyaga qaytamiz.
