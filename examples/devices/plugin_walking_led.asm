; Maqsad: bitta 1 bitni shift register’ning Q0 pinidan Q7 pinigacha yurgizish.
; Avval Custom plugins menyusidan Shift register oynasini oching.
        org 0                 ; Kod boshlanishi.
        ld sp,$7ffe           ; CALL/RET va PUSH/POP uchun stack adresi.
        xor a                 ; A=0: clock’ni past darajaga qo‘yish qiymati.
        out ($11),a           ; CLK=0, hali shift sodir bo‘lmaydi.
        out ($12),a           ; Barcha register bitlarini tozalaymiz.
        inc a                 ; A=1: serial kirishga bitta 1 bit beramiz.
        out ($10),a           ; SER=1, o‘zi yolg‘iz register’ni o‘zgartirmaydi.
        out ($11),a           ; CLK 0→1: 1 bit Q0 ga kiradi, register=$01.
        call delay            ; Birinchi LED’ni ko‘rish uchun pauza.
        xor a                 ; Keyingi shiftlarda nol bitlar kiritamiz.
        out ($10),a           ; SER=0: oldingi 1 bit chapga yuradi.
        ld b,7                ; Q0 dan Q7 gacha yana yettita shift kerak.
next_led:                     ; Navbatdagi LED’ga o‘tish loop’i.
        xor a                 ; CLK=0 uchun A ni tayyorlaymiz.
        out ($11),a           ; Falling edge shift qilmaydi.
        inc a                 ; CLK=1 qiymatini tayyorlaymiz.
        out ($11),a           ; Rising edge: register bittaga chapga siljiydi.
        call delay            ; LED o‘zgarishini ko‘z bilan ko‘rish uchun kutamiz.
        djnz next_led         ; B ni kamaytirib, barcha 7 shiftni tugatamiz.
        in a,($10)            ; Register’ning parallel qiymatini o‘qiymiz: $80.
        ld ($4000),a          ; Natijani RAM’da saqlaymiz.
        halt                  ; Faqat Q7 yonadi: A va [$4000]=$80.
delay:                        ; Har bir LED uchun qisqa kutish subroutine’i.
        push bc               ; Tashqi B hisoblagichini saqlaymiz.
        ld bc,2000            ; 100 kHz’da taxminan yarim soniyalik loop.
wait_loop:                    ; Kutish hisoblagichini kamaytirish nuqtasi.
        dec bc                ; Qolgan takrorlar sonini kamaytiramiz.
        ld a,b                ; BC yuqori baytini A ga olamiz.
        or c                  ; BC nol bo‘lsa Z=1 bo‘ladi.
        jr nz,wait_loop       ; BC nol bo‘lmaguncha kutishni davom ettiramiz.
        pop bc                ; Asosiy loop hisoblagichini qaytaramiz.
        ret                   ; CALL’dan keyingi instruktsiyaga qaytamiz.
