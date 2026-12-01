        ORG $0000
        LD HL, array
        HALT
        ORG $4000
array:  DB 1, 2, 3, 4, 5
