; LCD 20x4: drive all data/control pins, poll busy and print four rows.
; Virtual GPIO ports (low 8 address bits decoded):
; $10 = D0-D7 latch/read bus; $11 bits 0=RS, 1=RW, 2=E, 3=backlight A.
; $12 = VO DAC: 0=0V (max contrast), 255=5V (no contrast).
; VSS/K = GND, VDD = +5V. LCD timing: 1MHz virtual CPU clock.
; Suggested Run speed: 100000 or 1000000 T/s.
LCD_BUS:    equ $10
LCD_CTRL:   equ $11
LCD_VO:     equ $12

        org $0000
        di
        ld sp,$fffe
        ld a,8                 ; backlight ON, E=RW=RS=0
        out (LCD_CTRL),a
        ld a,38                ; VO ~0.75V
        out (LCD_VO),a
        ld a,$38               ; 8-bit bus, 2 internal lines, 5x8 font
        call lcd_command
        ld a,$0c               ; display ON
        call lcd_command
        ld a,$06               ; increment AC, no display shift
        call lcd_command
        ld a,$01               ; clear (busy for 1520 us)
        call lcd_command

        ld a,$80               ; visible row 1 = DDRAM $00
        call lcd_command
        ld hl,line1
        call lcd_print
        ld a,$c0               ; visible row 2 = DDRAM $40
        call lcd_command
        ld hl,line2
        call lcd_print
        ld a,$94               ; visible row 3 = DDRAM $14
        call lcd_command
        ld hl,line3
        call lcd_print
        ld a,$d4               ; visible row 4 = DDRAM $54
        call lcd_command
        ld hl,line4
        call lcd_print

        ; Read back first character through D0-D7 (RS=RW=E=1).
        ld a,$80
        call lcd_command
        call lcd_wait
        ld a,11                ; BL=1, E=0, RW=1, RS=1
        out (LCD_CTRL),a
        ld a,15                ; E rising: LCD drives bus
        out (LCD_CTRL),a
        in a,(LCD_BUS)
        ld ($4000),a           ; H ($48) is visible in Memory at $4000
        ld a,11                ; E falling advances LCD address
        out (LCD_CTRL),a
        ld a,8                 ; release read, host drives bus again
        out (LCD_CTRL),a
        halt

; A = command. Preserve caller's A and DE.
lcd_command:
        call lcd_wait
        out (LCD_BUS),a         ; latch D0-D7 while E is low
        push af
        ld a,12                ; BL=1, E=1, RW=0, RS=0
        out (LCD_CTRL),a
        ld a,8                 ; E falling latches instruction
        out (LCD_CTRL),a
        pop af
        ret

; A = character. Preserve caller's A and DE.
lcd_data:
        call lcd_wait
        out (LCD_BUS),a
        push af
        ld a,13                ; BL=1, E=1, RW=0, RS=1
        out (LCD_CTRL),a
        ld a,9                 ; E falling latches character
        out (LCD_CTRL),a
        pop af
        ret

; Poll BF = D7 with RS=0, RW=1, E=1. Preserve AF and DE.
lcd_wait:
        push af
        push de
lcd_wait_loop:
        ld a,10                ; BL=1, E=0, RW=1, RS=0
        out (LCD_CTRL),a
        ld a,14                ; E high: LCD drives BF + address counter
        out (LCD_CTRL),a
        in a,(LCD_BUS)
        ld d,a
        ld a,10                ; E falling with RW still high
        out (LCD_CTRL),a
        ld a,8                 ; now return bus to write direction
        out (LCD_CTRL),a
        bit 7,d
        jr nz,lcd_wait_loop
        pop de
        pop af
        ret

lcd_print:
        ld a,(hl)
        or a
        ret z
        call lcd_data
        inc hl
        jr lcd_print

line1:  db "HELLO FROM Z80!",0
line2:  db "LCD 20x4 - 8 BIT",0
line3:  db "RS RW E + D0-D7",0
line4:  db "ALL 16 PINS WIRED",0
