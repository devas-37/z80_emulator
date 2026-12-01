; I/O 2: BC to‘liq port adresi, A esa yuboriladigan data.
; Emulatorning oddiy port modeli oxirgi yozilgan qiymatni qaytaradi.
; Haqiqiy qurilmada read natijasi qurilmaning o‘ziga bog‘liq.
        org 0                   ; Dastur boshlanishi.
        ld bc,$1271             ; Address bus uchun to‘liq 16-bit port.
        ld a,$5a                ; Data bus uchun $5A.
        out (c),a               ; Address=$1271; data=$5A.
        xor a                   ; A=0; BC adresi o‘zgarmaydi.
        in a,(c)                ; Emulator oddiy portidan $5A qaytadi.
        ld ($4000),a            ; Kutilgan qiymat: $5A.
        halt                    ; Immediate OUT bilan farqini kuzating.
