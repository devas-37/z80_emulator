; PS/2: wait for one raw scancode and store it at $4000.
; The keyboard window opens on the first status read. Send e.g. 1C.
PS2_STATUS: equ $0064           ; PS/2 ready status porti; Settings’dan olinadi.
PS2_DATA: equ $0060             ; PS/2 FIFO data porti; Settings’dan olinadi.
        org 0                   ; Dastur boshlanish adresini $0000 deb belgilaymiz.
poll:                           ; Tayyor bayt paydo bo‘lguncha statusni tekshirish loop’i.
        ld bc,PS2_STATUS        ; BC ga PS2_STATUS portining to‘liq 16-bit adresini olamiz.
        in a,(c)                ; Tanlangan portdan A ga bitta bayt o‘qiymiz.
        and 1                   ; AND maskasi bilan faqat kerakli bitlarni ajratamiz; nol natija Z flagini yoqadi.
        jr z,poll               ; Z=1 (natija nol) bo‘lsa poll label’iga o‘tamiz.
        ld bc,PS2_DATA          ; BC ga PS2_DATA portining to‘liq 16-bit adresini olamiz.
        in a,(c)                ; Tanlangan portdan A ga bitta bayt o‘qiymiz.
        ld ($4000),a            ; A qiymatini ($4000) orqali ko‘rsatilgan xotiraga yozamiz.
        halt                    ; CPU’ni HALT holatiga o‘tkazamiz; interrupt yoki reset uni uyg‘otadi.
