; I/O 6: portdan INIR orqali RAM buferiga blok o‘qish.
; Haqiqiy FIFO bo‘lsa har o‘qishda keyingi bayt kelishi mumkin.
; Bu namunadagi ulanmagan emulator portlari $FF qaytaradi.
        org 0                   ; Dastur boshlanishi.
        ld hl,$4000             ; Qabul buferi: oddiy RAM, VGA hududidan tashqarida.
        ld b,4                  ; To‘rtta bayt qabul qilamiz.
        ld c,$75                ; Portning pastki bayti.
        inir                    ; IN + RAM write + HL oshishi + B kamayishi takrorlanadi.
        halt                    ; RAM $4000..$4003=FF FF FF FF; B=0; HL=$4004.
; INIR’da B o‘zgarishi address bus’ning yuqori baytini ham o‘zgartiradi.
