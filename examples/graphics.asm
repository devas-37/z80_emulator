; Build, Run, Devices / VGA display, then select Graph mode.
; Mono1 320x200: 40 bytes per row, MSB is the left pixel.
        org $0000
        ld hl,$8000
        ld b,200
row:
        ld c,40
        ld a,b
        and 8
        jr z,dark
        ld a,$aa
        jr fill
dark:
        ld a,$55
fill:
        ld (hl),a
        inc hl
        dec c
        jr nz,fill
        djnz row
        halt
