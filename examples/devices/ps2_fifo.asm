; Maqsad: PS/2 FIFO’dan ketma-ket ikkita raw scancode o‘qish.
PS2_STATUS: equ $0064         ; FIFO bo‘shligini tekshirish porti, Settings’dan olinadi.
PS2_DATA: equ $0060           ; FIFO’dan bitta bayt oladigan port, Settings’dan olinadi.
        org 0                 ; Kod boshlanishi.
        ld hl,$4000           ; Kelgan ikki bayt uchun RAM buferi.
        ld d,2                ; Qabul qilinadigan baytlar soni.
wait_key:                     ; Har bir bayt kelguncha kutish nuqtasi.
        ld bc,PS2_STATUS      ; Status portining to‘liq adresini tanlaymiz.
        in a,(c)              ; Bit 0: FIFO’da bayt bo‘lsa 1.
        and 1                 ; Faqat ready bitini ajratamiz.
        jr z,wait_key         ; FIFO bo‘sh bo‘lsa qayta tekshiramiz.
        ld bc,PS2_DATA        ; Endi tayyor baytni data portidan olamiz.
        in a,(c)              ; Bitta baytni FIFO’dan chiqarib A ga joylaymiz.
        ld (hl),a             ; Shu baytni navbatdagi RAM adresiga yozamiz.
        inc hl                ; Keyingi bayt uchun adresni oshiramiz.
        dec d                 ; Qolgan baytlar sonini kamaytiramiz.
        jr nz,wait_key        ; Ikkinchi baytni ham kutamiz.
        halt                  ; Keyboard’dan 1C 32 yuboring: $4000..$4001=1C 32.
