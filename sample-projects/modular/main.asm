; Open sample-projects/modular with Open Folder, then Build and Run.
        org $0000
        ld sp,$fffe
        call answer
        ld ($4000),a
        halt
        include "lib/answer.inc"
