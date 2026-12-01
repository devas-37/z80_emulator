; z80asm 1.8 native output fixture

org $8000
value: equ $1234
 LD HL,array
 HALT
org $4000
array:
 DB 1,2,3,4,5
 DW value
 DS 5,$AA
