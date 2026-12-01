; Maqsad: AND bitlarni ajratadi, OR yoqadi, XOR almashtiradi, CPL teskarilaydi.
        org 0                 ; Kod boshlanishi.
        ld a,$aa              ; Boshlang‘ich naqsh: 10101010.
        and $0f               ; Yuqori 4 bitni tozalaymiz: 00001010=$0A.
        ld ($4000),a          ; AND natijasini saqlaymiz.
        or $80                ; Bit 7 ni yoqamiz: 10001010=$8A.
        ld ($4001),a          ; OR natijasini saqlaymiz.
        xor $0f               ; Pastki 4 bitni almashtiramiz: 10000101=$85.
        ld ($4002),a          ; XOR natijasini saqlaymiz.
        cpl                   ; A ning barcha bitlarini teskarilaymiz: $7A.
        ld ($4003),a          ; Oxirgi natija $4003=$7A.
        halt                  ; Memory’da $0A $8A $85 $7A ni solishtiring.
