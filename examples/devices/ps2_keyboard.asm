; PS/2 keyboard: select PS/2 in the Keyboard panel, then press any key.
; Scan Code Set 2 bytes (not ASCII). A press = $1C, release = $F0 $1C.
PS2_STATUS: equ $64
PS2_DATA: equ $60
        org 0
        ld hl,$4000
poll:
        in a,(PS2_STATUS)
        and 1
        jr z,poll
        in a,(PS2_DATA)
        ld (hl),a
        inc hl
        ld a,h
        cp $41
        jr nz,poll
        ld hl,$4000
        jr poll
