<script lang="ts">
    import { onMount } from "svelte"
    import { Lcd2004 } from "../src/lcd2004/index.ts"
    import LcdDisplay from "../src/lcd2004/Lcd2004.svelte"

    const lcd = new Lcd2004()
    lcd.command(0x38) // 8-bit, 2 internal lines, 5x8 dots
    lcd.command(0x0c) // display on, cursor off
    lcd.command(0x06) // increment address, no display shift
    lcd.clear()
    lcd.createChar(0, [0, 10, 31, 31, 14, 4, 0, 0])
    lcd.setCursor(0, 0)
    lcd.print("Z80 LAB - LCD 20x4")
    lcd.setCursor(0, 1)
    lcd.print("HD44780 / A00 ROM")
    lcd.setCursor(0, 2)
    lcd.data(0)
    lcd.print(" Custom character")
    lcd.setCursor(0, 3)
    lcd.print("Counter: ")
    let snapshot = $state.raw(lcd.snapshot())
    let counter = 0
    let backlight = $state(true)
    let contrast = $state(0.85)

    onMount(() => {
        const timer = setInterval(() => {
            lcd.advance(100000)
            snapshot = lcd.snapshot()
        }, 100)
        return () => clearInterval(timer)
    })
    function count() {
        lcd.setCursor(9, 3)
        lcd.print(String(++counter).padEnd(10).slice(0, 10))
        snapshot = lcd.snapshot()
    }
</script>

<div class="demo">
    <LcdDisplay {snapshot} {backlight} {contrast} />
    <div class="controls">
        <button onclick={count}>Count +1</button>
        <label><input type="checkbox" bind:checked={backlight} />Backlight</label>
        <label>Contrast <input type="range" min="0" max="1" step="0.05" bind:value={contrast} /></label>
    </div>
</div>

<style>
    .demo { max-width: 720px; padding: 24px; }
    .controls { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; margin-top: 16px; }
    label { display: flex; align-items: center; gap: 6px; }
</style>
