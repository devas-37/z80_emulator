; Maqsad: loop ichida 1 dan 10 gacha sonlarni yig‘ish.
        org 0                 ; Kod boshlanishi.
        xor a                 ; A=0: yig‘indini noldan boshlaymiz.
        ld b,10               ; B — takrorlash soni, DJNZ uni kamaytiradi.
        ld c,1                ; C — navbatdagi qo‘shiladigan son.
add_next:                     ; Har bir iteratsiya boshlanishi.
        add a,c               ; A=A+C; navbatdagi son yig‘indiga qo‘shiladi.
        inc c                 ; Keyingi iteratsiya uchun C ni oshiramiz.
        djnz add_next         ; B ni kamaytirib, nol bo‘lmasa takrorlaymiz.
        ld ($4000),a          ; 1+2+...+10=55=$37 ni saqlaymiz.
        halt                  ; Yakunda A=55, B=0, C=11.
