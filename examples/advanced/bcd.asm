; Maqsad: packed BCD’da har yarim bayt bitta o‘nlik raqam saqlaydi.
        org 0                 ; Kod boshlanishi.
        ld a,$09              ; BCD 09: oddiy 9 soni.
        add a,1               ; Binary natija $0A hali to‘g‘ri BCD emas.
        daa                   ; ADD flaglari orqali BCD natijaga tuzatamiz: $10.
        ld ($4000),a          ; O‘nlik 10 ning BCD kodini saqlaymiz.
        add a,$15             ; BCD 15 ni qo‘shamiz.
        daa                   ; Natija BCD $25, ya’ni o‘nlik 25.
        ld ($4001),a          ; Ikkinchi natijani saqlaymiz.
        sub $07               ; BCD 7 ni ayiramiz; DAA oldidan N/H/C muhim.
        daa                   ; SUB natijasini tuzatamiz: BCD $18.
        ld ($4002),a          ; O‘nlik 18 ning BCD kodini saqlaymiz.
        halt                  ; $4000..$4002 da HEX ko‘rinishida 10 25 18 chiqadi.
