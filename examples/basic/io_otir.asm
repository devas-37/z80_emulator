; I/O 5: RAM jadvalidagi baytlarni OTIR orqali chiqarish.
; C=portning pastki bayti, B=baytlar soni, HL=manba.
; OTIR’da B kamayadi: to‘liq 16-bit port adresining yuqori bayti ham o‘zgaradi.
; Pastki 8 bitni decode qiladigan qurilma buni bitta $74 port sifatida ko‘radi.
        org 0                   ; Dastur boshlanishi.
        ld hl,pattern           ; Chiqariladigan jadval adresi.
        ld b,4                  ; To‘rtta bayt yuboriladi.
        ld c,$74                ; Portning pastki bayti.
        otir                    ; Ketma-ket data: 01 02 04 08; HL oshadi, B nolga tushadi.
        ld a,b                  ; Yakuniy hisoblagich 0.
        ld ($4000),a            ; Memory $4000=0; I/O trace’da to‘rtta OUT bor.
        halt                    ; HL jadval oxiridan keyingi adresda.
pattern:                        ; Bu instruction emas, data jadvali.
        db 1,2,4,8              ; Yuruvchi bit naqshi.
