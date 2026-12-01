; Custom devices: select "Shift register 8-bit", Attach, Build, Run.
; OUT $10: D0=serial data, D1=clock. IN $10: Q7..Q0.
; For OUT (n),A the Z80 also drives A on address bits A15..A8.
; This circuit uses A8/A9 for stable serial/clock levels, qualified by /IORQ,/WR.
; Eight zero shifts initialize the register; then shift A5 MSB first.
        org $0000
        ld b,8
clear:
        xor a
        out ($10),a
        ld a,2
        out ($10),a
        djnz clear
        ld c,$a5
        ld b,8
shift:
        rlc c
        ld a,c
        and 1
        out ($10),a
        or 2
        out ($10),a
        djnz shift
        xor a
        out ($10),a
        in a,($10)
        ld ($9000),a
        halt
; Expected: A=$A5, RAM[$9000]=$A5, LEDs Q7..Q0=10100101.
