; I/O 4: port qiymatidagi alohida bitlarni o‘zgartirish.
; Bu readback’ni qo‘llaydigan emulator oddiy port modeli uchun namuna.
; Write-only real qurilma uchun oxirgi yozilgan baytni RAM’da saqlash kerak.
        org 0                   ; Dastur boshlanishi.
        ld bc,$0073             ; Barcha amallarda bir xil port adresi.
        ld a,$0f                ; Boshlang‘ich qiymat: 00001111.
        out (c),a               ; Portni boshlang‘ich holatga qo‘yamiz.
        in a,(c)                ; Emulator portining oldingi qiymatini o‘qiymiz.
        or $80                  ; Bit 7 ni yoqamiz: 10001111.
        and $fd                 ; Bit 1 ni o‘chiramiz: 10001101.
        out (c),a               ; Yangilangan qiymatni qayta yuboramiz.
        ld ($4000),a            ; Kutilgan natija: $8D.
        halt                    ; Boshqa bitlar saqlanganini tekshiring.
