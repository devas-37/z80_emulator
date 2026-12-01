; Maqsad: Rust plotter’ga X/Y juftliklarini OUT orqali yuborib diagonal chizish.
; Avval Custom plugins menyusidan Rust plotter oynasini oching.
        org 0                 ; Kod boshlanishi.
        xor a                 ; Clear buyrug‘i uchun A=0.
        out ($13),a           ; Oldingi nuqtalarni tozalaymiz.
        ld d,0                ; D — joriy X koordinatasi.
        ld b,32               ; Diagonal uchun 32 ta nuqta yuboramiz.
next_point:                   ; Bitta X/Y juftligini yuborish nuqtasi.
        ld a,d                ; Joriy X ni A ga ko‘chiramiz.
        out ($10),a           ; Plotter X ni eslab qoladi, hali nuqta chizilmaydi.
        cpl                   ; 8-bit Y=255-X: diagonal uchun teskari koordinata.
        out ($11),a           ; Y yuborilganda plotter (X,Y) nuqtasini qo‘shadi.
        ld a,d                ; Keyingi X ni hisoblash uchun D ni qayta olamiz.
        add a,8               ; X ni sakkiz pikselga oshiramiz.
        ld d,a                ; Keyingi iteratsiya X qiymatini saqlaymiz.
        djnz next_point       ; B ni kamaytirib, 32 ta nuqta chizamiz.
        in a,($12)            ; Oxirgi Y ni o‘qiymiz: 255-248=7.
        ld ($4000),a          ; Qayta o‘qilgan 7 qiymatini RAM’da saqlaymiz.
        halt                  ; GPUI oynada (0,255) dan (248,7) gacha diagonal.
