; Maqsad: Mono1’da bitta bayt sakkiz gorizontal pikselni ifodalaydi.
GRAPH_VRAM: equ $8000         ; Grafik bufer boshlanishi Settings’dan olinadi.
GRAPH_ROW_BYTES: equ 40       ; Bitta satrning baytlari: ceil(width/8), Settings’dan olinadi.
        org 0                 ; Kod boshlanishi.
        ld hl,GRAPH_VRAM      ; HL birinchi satrning birinchi baytiga qaraydi.
        ld (hl),0             ; Shu sakkiz pikselni o‘chiramiz.
        set 7,(hl)            ; MSB chapda: (x=0,y=0) pikselini yoqamiz.
        set 0,(hl)            ; Shu baytning o‘ng cheti: (x=7,y=0) ham yonadi.
        ld de,GRAPH_ROW_BYTES ; Bir satr pastga tushish uchun baytlar soni.
        add hl,de             ; HL ikkinchi satrning birinchi baytiga o‘tadi.
        ld (hl),0             ; Ikkinchi satrdagi dastlabki sakkiz pikselni o‘chiramiz.
        set 6,(hl)            ; Bit 6: (x=1,y=1) pikseli yonadi.
        halt                  ; Graph mode’da uch nuqta; bufer baytlari $81 va $40.
