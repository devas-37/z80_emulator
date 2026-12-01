<script lang="ts">
    import { onMount } from "svelte"
    import type { LcdSnapshot } from "./lcd2004.ts"

    let { snapshot, backlight = true, contrast = 0.85, label = "LCD 20×4", blue = $bindable(false) }: {
        snapshot: LcdSnapshot
        backlight?: boolean
        contrast?: number
        label?: string
        blue?: boolean
    } = $props()
    let canvas: HTMLCanvasElement
    let size = $state.raw({ width: 0, height: 0, dpr: 1 })
    const opacity = $derived(Number.isFinite(contrast) ? Math.max(0, Math.min(1, contrast)) : 0.85)
    const colorName = $derived(blue ? "White on blue" : "Black on green")

    onMount(() => {
        function measure() {
            const bounds = canvas.getBoundingClientRect()
            const dpr = window.devicePixelRatio || 1
            if (bounds.width !== size.width || bounds.height !== size.height || dpr !== size.dpr)
                size = { width: bounds.width, height: bounds.height, dpr }
        }
        const observer = new ResizeObserver(measure)
        observer.observe(canvas)
        let resolution: MediaQueryList
        function watchResolution() {
            resolution?.removeEventListener("change", watchResolution)
            resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
            resolution.addEventListener("change", watchResolution)
            measure()
        }
        watchResolution()
        window.addEventListener("resize", measure)
        return () => {
            observer.disconnect()
            resolution.removeEventListener("change", watchResolution)
            window.removeEventListener("resize", measure)
        }
    })

    $effect(() => {
        const pixels = snapshot.pixels
        const lit = backlight
        const alpha = opacity
        const isBlue = blue
        const { width, height, dpr } = size
        if (!canvas || width <= 0 || height <= 0) return
        const context = canvas.getContext("2d")
        if (!context) return
        const pixelWidth = Math.max(1, Math.round(width * dpr))
        const pixelHeight = Math.max(1, Math.round(height * dpr))
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, pixelWidth, pixelHeight)
        context.setTransform(pixelWidth / 405, 0, 0, pixelHeight / 165, 0, 0)
        context.globalAlpha = 1
        context.fillStyle = "#252b27"
        context.strokeStyle = "#141a16"
        context.lineWidth = 2
        context.beginPath()
        context.roundRect(1, 1, 403, 163, 6)
        context.fill()
        context.stroke()
        context.fillStyle = isBlue ? (lit ? "#1539b8" : "#1e2b53") : (lit ? "#b7d75b" : "#70845a")
        context.beginPath()
        context.roundRect(13, 11, 379, 143, 2)
        context.fill()
        context.fillStyle = isBlue ? "#ffffff" : "#18351e"
        for (let cell = 0; cell < 80; cell++) {
            const glyph = pixels[cell]
            for (let row = 0; row < 8; row++) {
                const bits = glyph?.[row] ?? 0
                for (let col = 0; col < 5; col++) {
                    context.globalAlpha = bits & (1 << (4 - col)) ? alpha : 0.07
                    context.fillRect(24 + (cell % 20) * 18 + col * 3, 21 + Math.floor(cell / 20) * 33 + row * 3, 2.5, 2.5)
                }
            }
        }
        context.globalAlpha = 1
    })
</script>

<button
    type="button"
    class="lcd"
    aria-label={`${label}: ${colorName}. Switch to ${blue ? "Black on green" : "White on blue"}`}
    title={`${colorName} · Click to change color`}
    onclick={() => { blue = !blue }}
>
    <canvas bind:this={canvas} width="405" height="165" aria-label={`${label} — ${colorName}`}>{label}</canvas>
</button>

<style>
    .lcd {
        display: block;
        width: 100%;
        max-width: 810px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 6px;
        background: transparent;
        cursor: pointer;
    }
    .lcd:focus-visible { outline: none; border-color: var(--border-focused);  }
    canvas { display: block; width: 100%; height: auto; aspect-ratio: 405 / 165; }
</style>
