; Build, then Run. Devices / VGA display and select Text mode.
; Text VRAM: $8000, 80 x 25 [ASCII, color] cells.
        org $0000

        ld hl,$8000
        ld bc,2000
clear:
        ld (hl),32
        inc hl
        ld (hl),$17
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,clear

        ld hl,message
        ld de,$8148
print:
        ld a,(hl)
        or a
        jr z,done
        ld (de),a
        inc de
        ld a,$1e
        ld (de),a
        inc de
        inc hl
        jr print
done:
        halt

message:
        db "HELLO FROM THE RUST Z80 EMULATOR!",0
