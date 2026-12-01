; Default device ports; low 8-bit address decoding.
; Devices / LCD 160n, then Run to view the result.
; Send raw PS/2 test bytes in Settings / PS/2, then resume Run.
        org 0
        ld a,$0f              ; Display ON, cursor ON, blink ON
        out ($20),a
        ld a,1
        out ($20),a
        ld hl,message
print:
        ld a,(hl)
        or a
        jr z,keyboard
        out ($21),a
        inc hl
        jr print
keyboard:
        ld bc,$0064
        in a,(c)
        and 1
        jr z,keyboard
        ld bc,$0060
        in a,(c)
        ld ($9000),a
        halt
message:
        db "Z80 LCD READY",0
