; Maqsad: CP qiymatni saqlab, Z va C flaglari orqali taqqoslaydi.
        org 0                 ; Kod boshlanish adresi.
        ld a,7                ; Taqqoslanadigan son; 5 yoki 3 bilan ham sinab ko‘ring.
        cp 5                  ; A o‘zgarmaydi; 7-5 natijasining flaglari hisoblanadi.
        jr z,equal            ; A=5 bo‘lsa Z=1 va equal ga o‘tamiz.
        jr c,smaller          ; Unsigned A<5 bo‘lsa C=1 va smaller ga o‘tamiz.
        ld b,3                ; Ikkala shart yolg‘on: A>5, natija kodi 3.
        jr save               ; Boshqa tarmoqlardan o‘tmasdan saqlashga boramiz.
equal:                        ; Tenglik holati uchun label.
        ld b,2                ; A=5 bo‘lsa natija kodi 2.
        jr save               ; smaller tarmog‘ini chetlab o‘tamiz.
smaller:                      ; Kichiklik holati uchun label.
        ld b,1                ; A<5 bo‘lsa natija kodi 1.
save:                         ; Barcha tarmoqlar shu yerga keladi.
        ld a,b                ; Natija kodini xotiraga yozish uchun A ga olamiz.
        ld ($4000),a          ; Ushbu dasturda $4000=3 chiqadi.
        halt                  ; Step bilan JR yo‘nalishini kuzating.
