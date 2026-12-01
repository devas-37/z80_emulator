; I/O 1: immediate OUT; data va port adresi alohida tushunchalar.
; OUT (n),A uchun address=(A<<8)|n; bu yerda $A570.
        org 0                   ; Dastur $0000 dan boshlanadi.
        ld a,$a5                ; Yuboriladigan bayt: 10100101.
        out ($70),a             ; Data=$A5; address=$A570; /IORQ va /WR faollashadi.
        ld ($4000),a            ; Natijani oddiy RAM’da ham saqlaymiz.
        halt                    ; I/O trace’da address va data’ni solishtiring.
