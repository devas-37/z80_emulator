; I/O 3: ulanmagan portdan o‘qish.
; Emulator ulanmagan port uchun $FF qaytaradi; real hardware natijasi kafolatlanmaydi.
        org 0                   ; Dastur boshlanishi.
        ld bc,$0072             ; Standart LCD/PS2 portlaridan boshqa port.
        in a,(c)                ; /IORQ va /RD; qurilmadan bayt qabul qilish.
        ld ($4000),a            ; Emulator’da $FF.
        and 1                   ; Faqat bit 0 ni ajratamiz: $FF AND 1 = 1.
        ld ($4001),a            ; Ajratilgan input biti: 1.
        halt                    ; Memory $4000..$4001: FF 01.
