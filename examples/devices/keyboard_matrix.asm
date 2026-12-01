; ZX Spectrum keyboard: hold A; its matrix bit is copied to RAM $4000.
; Focus the keyboard panel first. This is matrix input, not ASCII or PS/2.
        org 0
        ld bc,$fdfe            ; select half-row A S D F G (A9 low)
poll:
        in a,(c)
        ld ($4000),a           ; $FF = released, $FE = A held
        jr poll
