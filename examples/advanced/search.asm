; Maqsad: CPIR bilan baytni blok ichidan qidirish.
        org 0                 ; Kod boshlanishi.
        ld a,42               ; Qidiriladigan qiymat.
        ld hl,values          ; HL blokning birinchi baytiga qaraydi.
        ld bc,4               ; Blokda to‘rtta bayt bor.
        cpir                  ; Mos baytgacha yoki BC=0 bo‘lguncha solishtiradi.
        ld ($4000),hl         ; HL topilgan baytdan keyingi adresni ko‘rsatadi.
        ld ($4002),bc         ; Tekshirilmagan baytlar soni: 1.
        jr nz,not_found       ; Z=0 bo‘lsa qiymat topilmagan.
        ld a,1                ; Z=1: topilganini 1 bilan belgilaymiz.
        jr save               ; Topilmadi tarmog‘ini chetlab o‘tamiz.
not_found:                    ; Qiymat blokda bo‘lmagan holat.
        xor a                 ; A=0: topilmadi belgisi.
save:                         ; Qidiruv natijasini yozish nuqtasi.
        ld ($4004),a          ; Ushbu jadval uchun $4004=1.
        halt                  ; HL dan bir bayt oldingi qiymat 42 ekanini tekshiring.
values:                       ; Qidiriladigan blokning boshlanishi.
        db 3,7,42,9           ; 42 — uchinchi element, undan keyin bitta bayt qoladi.
