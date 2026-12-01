; Maqsad: jadvaldan indeks orqali qiymat olish.
        org 0                 ; Dastur boshlanishi.
        ld hl,values          ; HL jadvalning birinchi baytiga qaraydi.
        ld de,3               ; Noldan sanaladigan indeks: 3 — to‘rtinchi element.
        add hl,de             ; HL=jadval adresi+indeks.
        ld a,(hl)             ; To‘rtinchi elementni o‘qiymiz: 40.
        ld ($4000),a          ; Topilgan qiymatni $4000 ga yozamiz.
        halt                  ; HALT jadval baytlarini kod sifatida bajarishdan saqlaydi.
values:                       ; Lookup jadvalining boshlanish label’i.
        db 10,20,30,40,50      ; Har bir qiymat xotirada bittadan bayt egallaydi.
