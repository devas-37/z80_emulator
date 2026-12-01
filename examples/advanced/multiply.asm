; Maqsad: shift-and-add algoritmi bilan unsigned 13*3 ni hisoblash.
        org 0                 ; Kod boshlanishi.
        ld bc,13              ; BC — 16-bit ko‘payuvchi.
        ld a,3                ; A — 8-bit ko‘paytiruvchi, uning bitlarini tekshiramiz.
        ld hl,0               ; HL — yig‘iladigan 16-bit natija.
        ld e,8                ; A dagi barcha 8 bit uchun sakkiz iteratsiya.
next_bit:                     ; Navbatdagi ko‘paytiruvchi bitini tekshirish.
        srl a                 ; A ni o‘ngga surib, eski bit 0 ni carry’ga chiqaramiz.
        jr nc,skip_add        ; Bit 0 bo‘lsa qo‘shishni tashlab o‘tamiz.
        add hl,bc             ; Bit 1 bo‘lsa joriy ko‘payuvchini natijaga qo‘shamiz.
skip_add:                     ; Ikkala holatda ham ko‘payuvchini keyingi bitga tayyorlaymiz.
        sla c                 ; BC pastki baytini chapga surib, bit 7 ni carry’ga olamiz.
        rl b                  ; Carry’ni B bit 0 ga kiritamiz: BC butunlay chapga siljiydi.
        dec e                 ; Qolgan bitlar hisoblagichini kamaytiramiz.
        jr nz,next_bit        ; Sakkiz bit tugamaguncha takrorlaymiz.
        ld ($4000),hl         ; Natija 39=$0027, xotirada 27 00 bo‘ladi.
        halt                  ; HL=39; bu usul apparat MUL instruction’ini talab qilmaydi.
