// Recorder (CDP screencast with cuts), in-page overlay (cursor, captions, title cards) and helpers.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep } from '../../../scripts/lib/flow-common.mjs'

export { sleep }

export class Recorder {
  constructor(page, dir) {
    this.page = page
    this.dir = dir
    this.frames = []
    this.marks = []
    this.events = []
    this.segments = []
    this.recording = false
    this.skipped = 0
    this.pausedAt = 0
    this.t0 = 0
    this.pending = []
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
  }

  now() {
    return Date.now() / 1000
  }

  /** Timeline seconds for a wall-clock second. */
  tl(wall) {
    return wall - this.t0 - this.skipped
  }

  add(buffer, wall) {
    const last = this.frames.at(-1)
    const t = Math.max(this.tl(wall), last ? last.t + 0.001 : 0)
    const file = `f${String(this.frames.length).padStart(5, '0')}.jpg`
    this.frames.push({ t, file })
    writeFileSync(join(this.dir, file), buffer)
  }

  async forceFrame() {
    const buffer = await this.page.screenshot({ type: 'jpeg', quality: 93 })
    this.add(buffer, this.now())
  }

  async start() {
    this.cdp = await this.page.context().newCDPSession(this.page)
    this.cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      if (!this.recording) return
      const wall = metadata.timestamp ?? this.now()
      if (wall < this.resumedAt) return
      this.add(Buffer.from(data, 'base64'), wall)
    })
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, everyNthFrame: 1 })
    this.t0 = this.now()
    this.resumedAt = this.t0
    this.recording = true
    this.segments.push({ wall: this.t0, t: 0 })
    await this.forceFrame()
  }

  mark(name) {
    this.marks.push({ name, t: this.tl(this.now()) })
    console.log(`[${this.tl(this.now()).toFixed(2)}s] ${name}`)
  }

  /** A sound cue at this moment of the timeline; `data` rides along for audio.mjs. */
  event(type, data) {
    if (this.recording) this.events.push({ type, t: this.tl(this.now()), ...data })
  }

  /** Runs `fn` off the record: the timeline resumes at the moment it paused. */
  async cut(fn) {
    await this.forceFrame()
    this.recording = false
    this.pausedAt = this.now()
    this.segments.at(-1).wallEnd = this.pausedAt
    try {
      return await fn()
    } finally {
      const wall = this.now()
      this.skipped += wall - this.pausedAt
      this.resumedAt = wall
      this.recording = true
      this.segments.push({ wall, t: this.tl(wall) })
      await this.forceFrame()
    }
  }

  async stop() {
    await this.forceFrame()
    this.recording = false
    await this.cdp.send('Page.stopScreencast').catch(() => {})
    const duration = this.tl(this.now())
    this.segments.at(-1).wallEnd = this.now()
    writeFileSync(
      join(this.dir, 'frames.json'),
      JSON.stringify(
        {
          duration,
          // Set by a take that is timed for one assemble speed; assemble and audio default to it.
          ...(this.speed ? { speed: this.speed } : {}),
          frames: this.frames,
          marks: this.marks,
          events: this.events,
          segments: this.segments,
        },
        null,
        1,
      ),
    )
    console.log(`recorded ${this.frames.length} frames, ${duration.toFixed(2)}s`)
  }
}

/** Installs the overlay: everything is styled through CSSOM, which the app's CSP allows. */
export async function installOverlay(page) {
  await page.evaluate(() => {
    const css = (el, styles) => Object.assign(el.style, styles)
    const display = getComputedStyle(document.documentElement).getPropertyValue('--font-display')
    const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-sans')
    const FLAME = '#ff8a1f'

    const root = document.createElement('div')
    root.id = 'sc-root'
    root.setAttribute('popover', 'manual')
    css(root, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '2147483647',
    })
    document.body.appendChild(root)
    root.showPopover()

    // --- spotlight -------------------------------------------------------
    // Dims everything but one rectangle; first in the root, so cursor, caption and card stay above.
    const spot = document.createElement('div')
    css(spot, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: '0',
      height: '0',
      boxSizing: 'border-box',
      borderRadius: '10px',
      border: `2px solid ${FLAME}`,
      boxShadow: '0 0 0 3000px rgba(5, 6, 9, 0.62), 0 0 30px rgba(255, 138, 31, 0.5)',
      opacity: '0',
    })
    // The lit region's name, as a tab on top of the frame: outside it, so it covers nothing lit.
    const spotLabel = document.createElement('div')
    css(spotLabel, {
      position: 'absolute',
      left: '14px',
      top: '-2px',
      transform: 'translateY(-100%)',
      padding: '5px 16px 3px',
      border: `2px solid ${FLAME}`,
      borderBottom: '0',
      borderRadius: '8px 8px 0 0',
      background: 'rgba(9, 10, 13, 0.96)',
      boxShadow: '0 -6px 22px rgba(255, 138, 31, 0.35)',
      fontFamily: display,
      fontSize: '22px',
      fontWeight: '700',
      letterSpacing: '0.2em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
      color: '#ffe6c7',
      textShadow: '0 0 12px rgba(255, 138, 31, 0.95), 0 0 30px rgba(255, 138, 31, 0.6)',
      opacity: '0',
      transition: 'opacity 220ms ease',
    })
    spot.appendChild(spotLabel)
    root.appendChild(spot)

    // --- caption ---------------------------------------------------------
    const caption = document.createElement('div')
    css(caption, {
      position: 'absolute',
      left: '50%',
      bottom: '122px',
      transform: 'translate(-50%, 18px)',
      opacity: '0',
      transition: 'opacity 260ms ease, transform 260ms ease',
      background: 'rgba(9, 10, 13, 0.94)',
      border: `1px solid rgba(255, 138, 31, 0.6)`,
      borderLeft: `6px solid ${FLAME}`,
      boxShadow: '0 12px 40px rgba(0,0,0,0.7), 0 0 34px rgba(255,138,31,0.22)',
      padding: '12px 30px 14px 24px',
      whiteSpace: 'nowrap',
      textAlign: 'left',
    })
    const kicker = document.createElement('div')
    css(kicker, {
      fontFamily: display,
      fontSize: '16px',
      fontWeight: '600',
      letterSpacing: '0.24em',
      textTransform: 'uppercase',
      color: FLAME,
      marginBottom: '2px',
    })
    const line = document.createElement('div')
    css(line, {
      fontFamily: display,
      fontSize: '34px',
      fontWeight: '600',
      letterSpacing: '0.03em',
      textTransform: 'uppercase',
      color: '#f4f1ea',
      lineHeight: '1.15',
    })
    caption.append(kicker, line)
    root.appendChild(caption)

    // --- cursor ----------------------------------------------------------
    const cursor = document.createElement('div')
    css(cursor, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: '28px',
      height: '28px',
      transform: 'translate(700px, 500px)',
      transition: 'transform 520ms cubic-bezier(0.22, 0.8, 0.24, 1)',
      filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.8))',
      opacity: '0',
    })
    const svgNs = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNs, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '28')
    svg.setAttribute('height', '28')
    const arrow = document.createElementNS(svgNs, 'path')
    arrow.setAttribute('d', 'M3 2 L3 19 L7.6 14.8 L10.6 21.6 L13.4 20.4 L10.5 13.7 L16.8 13.7 Z')
    arrow.setAttribute('fill', '#ffffff')
    arrow.setAttribute('stroke', '#111111')
    arrow.setAttribute('stroke-width', '1.4')
    arrow.setAttribute('stroke-linejoin', 'round')
    svg.appendChild(arrow)
    cursor.appendChild(svg)

    const ripple = document.createElement('div')
    css(ripple, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: '56px',
      height: '56px',
      marginLeft: '-28px',
      marginTop: '-28px',
      borderRadius: '50%',
      border: `3px solid ${FLAME}`,
      background: 'rgba(255,138,31,0.25)',
      opacity: '0',
      transform: 'translate(0px, 0px) scale(0.2)',
    })
    root.append(ripple, cursor)

    // --- title card ------------------------------------------------------
    const card = document.createElement('div')
    css(card, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background:
        'radial-gradient(ellipse 70% 60% at 50% 46%, rgba(255,138,31,0.13), rgba(255,138,31,0.02) 55%, rgba(8,9,12,0) 72%), #08090c',
      opacity: '0',
      transition: 'opacity 450ms ease',
    })
    const mk = (styles) => {
      const el = document.createElement('div')
      css(el, { fontFamily: display, textTransform: 'uppercase', textAlign: 'center', ...styles })
      card.appendChild(el)
      return el
    }
    const cardKicker = mk({
      fontSize: '22px',
      fontWeight: '600',
      letterSpacing: '0.34em',
      color: FLAME,
      marginBottom: '14px',
      transition: 'opacity 400ms ease, transform 400ms ease',
    })
    const cardTitle = mk({
      fontSize: '132px',
      fontWeight: '700',
      letterSpacing: '0.07em',
      lineHeight: '1.0',
      color: '#f4f1ea',
      textShadow: '0 0 60px rgba(255,138,31,0.35)',
      transition: 'opacity 400ms ease, transform 500ms cubic-bezier(0.2,0.8,0.2,1)',
    })
    const cardSub = mk({
      fontSize: '58px',
      fontWeight: '400',
      letterSpacing: '0.42em',
      marginRight: '-0.42em',
      color: '#a8a39a',
      lineHeight: '1.25',
      transition: 'opacity 400ms ease, transform 500ms cubic-bezier(0.2,0.8,0.2,1)',
    })
    const cardRule = document.createElement('div')
    css(cardRule, {
      width: '0px',
      height: '4px',
      background: FLAME,
      margin: '26px 0 24px',
      boxShadow: '0 0 24px rgba(255,138,31,0.8)',
      transition: 'width 600ms cubic-bezier(0.2,0.8,0.2,1)',
    })
    card.appendChild(cardRule)
    const cardLine = mk({
      fontFamily: sans,
      textTransform: 'none',
      fontSize: '30px',
      fontWeight: '500',
      color: '#e6e2da',
      letterSpacing: '0.01em',
      transition: 'opacity 450ms ease',
    })
    const cardFoot = mk({
      fontFamily: sans,
      textTransform: 'none',
      fontSize: '22px',
      fontWeight: '500',
      color: FLAME,
      marginTop: '18px',
      letterSpacing: '0.02em',
      transition: 'opacity 450ms ease',
    })
    const cardThanks = mk({
      fontFamily: sans,
      textTransform: 'none',
      fontSize: '21px',
      fontWeight: '500',
      color: '#a8a39a',
      marginTop: '46px',
      letterSpacing: '0.02em',
      transition: 'opacity 450ms ease',
    })
    root.appendChild(card)

    window.__sc = {
      raise() {
        root.hidePopover()
        root.showPopover()
      },
      caption(k, text, where) {
        if (!text) {
          css(caption, { opacity: '0', transform: 'translate(-50%, 18px)' })
          return
        }
        kicker.textContent = k
        line.textContent = text
        if (where === 'top') css(caption, { top: '86px', bottom: 'auto' })
        else if (typeof where === 'number') css(caption, { top: 'auto', bottom: `${where}px` })
        else css(caption, { top: 'auto', bottom: '122px' })
        css(caption, { opacity: '1', transform: 'translate(-50%, 0px)' })
      },
      cursorTo(x, y, ms) {
        css(cursor, {
          opacity: '1',
          transitionDuration: `${ms}ms`,
          transform: `translate(${x - 3}px, ${y - 2}px)`,
        })
      },
      cursorHide() {
        css(cursor, { opacity: '0' })
      },
      /** Shows the spotlight on a rectangle, or glides it there when it is already on. */
      spot(x, y, w, h, ms, label) {
        const left = Math.max(4, x)
        const top = Math.max(4, y)
        const glide = `${ms}ms cubic-bezier(0.4, 0, 0.2, 1)`
        const moving = spot.style.opacity === '1'
        const name = () => {
          spotLabel.textContent = label ?? ''
          css(spotLabel, { opacity: label ? '1' : '0' })
        }
        // On a glide the old name leaves first, so the text never changes in plain sight.
        if (moving && spotLabel.textContent !== (label ?? '')) {
          css(spotLabel, { opacity: '0' })
          setTimeout(name, 240)
        } else name()
        css(spot, {
          transition: moving
            ? `opacity 450ms ease, left ${glide}, top ${glide}, width ${glide}, height ${glide}`
            : 'opacity 450ms ease',
          left: `${left}px`,
          top: `${top}px`,
          width: `${Math.min(innerWidth - 4, x + w) - left}px`,
          height: `${Math.min(innerHeight - 4, y + h) - top}px`,
          opacity: '1',
        })
      },
      spotOff() {
        css(spot, { opacity: '0' })
      },
      ripple(x, y) {
        css(ripple, {
          transition: 'none',
          opacity: '0.95',
          transform: `translate(${x}px, ${y}px) scale(0.2)`,
        })
        void ripple.offsetWidth
        css(ripple, {
          transition: 'transform 420ms ease-out, opacity 420ms ease-out',
          opacity: '0',
          transform: `translate(${x}px, ${y}px) scale(1)`,
        })
      },
      card(content) {
        if (!content) {
          css(card, { opacity: '0' })
          return
        }
        cardKicker.textContent = content.kicker ?? ''
        cardTitle.textContent = content.title ?? ''
        css(cardTitle, { fontSize: content.titleSize ?? '132px' })
        cardSub.textContent = content.sub ?? ''
        cardLine.textContent = content.line ?? ''
        cardFoot.textContent = content.foot ?? ''
        cardThanks.replaceChildren()
        const names = content.thanks ?? []
        if (names.length > 0) {
          cardThanks.append('Special thanks to ')
          names.forEach((name, index) => {
            if (index > 0) cardThanks.append(index === names.length - 1 ? ' and ' : ', ')
            const strong = document.createElement('span')
            css(strong, { color: '#f4f1ea', fontWeight: '700' })
            strong.textContent = name
            cardThanks.append(strong)
          })
        }
        // An empty part takes no room, so what is left stays centred.
        for (const el of [cardKicker, cardSub, cardLine, cardFoot, cardThanks])
          css(el, { display: el.textContent ? '' : 'none' })
        // The rule sits under the title block, or right under the kicker when the card asks.
        const underKicker = content.ruleUnder === 'kicker'
        card.insertBefore(cardRule, underKicker ? cardTitle : cardLine)
        css(cardRule, { margin: underKicker ? '8px 0 26px' : '26px 0 24px' })
        css(cardRule, { width: content.rule === false ? '0px' : '420px' })
        css(card, {
          transitionDuration: content.instant ? '0ms' : `${content.fadeMs ?? 450}ms`,
          opacity: '1',
        })
      },
      cardStage(stage) {
        // stage 0: everything hidden, 1: title in, 2: rule + line in
        const hide = { opacity: '0', transform: 'translateY(26px)' }
        const show = { opacity: '1', transform: 'translateY(0px)' }
        css(cardKicker, stage >= 1 ? show : hide)
        css(cardTitle, stage >= 1 ? show : hide)
        css(cardSub, stage >= 1 ? show : hide)
        css(cardRule, { width: stage >= 2 ? '420px' : '0px' })
        css(cardLine, { opacity: stage >= 2 ? '1' : '0' })
        css(cardFoot, { opacity: stage >= 2 ? '1' : '0' })
        css(cardThanks, { opacity: stage >= 2 ? '1' : '0' })
      },
    }
  })
}

export function director(page, rec) {
  const sc = (method, ...args) => page.evaluate(([m, a]) => window.__sc[m](...a), [method, args])

  async function centre(target) {
    if (typeof target.x === 'number') return target
    const box = await target.boundingBox()
    if (!box) throw new Error('no bounding box for target')
    return {
      x: box.x + box.width * (target.__fx ?? 0.5),
      y: box.y + box.height * (target.__fy ?? 0.5),
    }
  }

  async function moveTo(target, ms = 520) {
    const point = await centre(target)
    await sc('cursorTo', point.x, point.y, ms)
    await page.mouse.move(point.x, point.y, { steps: 6 })
    await sleep(ms + 40)
    return point
  }

  async function click(target, { ms = 520, double = false, hold = 120 } = {}) {
    const point = await moveTo(target, ms)
    await sc('ripple', point.x, point.y)
    rec?.event('click')
    if (double) await page.mouse.dblclick(point.x, point.y)
    else await page.mouse.click(point.x, point.y)
    await sleep(hold)
    return point
  }

  /** Smooth wheel scroll at the cursor's current position. */
  async function scroll(totalY, { steps = 14, stepMs = 28 } = {}) {
    for (let i = 0; i < steps; i += 1) {
      await page.mouse.wheel(0, totalY / steps)
      await sleep(stepMs)
    }
  }

  /**
   * Spotlight on one target (locator or box) or around several; `pad` grows it on every side,
   * `label` names the region on the frame.
   */
  async function spot(target, { pad = 8, ms = 600, label } = {}) {
    const boxes = await Promise.all(
      [target].flat().map((t) => (typeof t.boundingBox === 'function' ? t.boundingBox() : t)),
    )
    if (boxes.some((box) => !box)) throw new Error('no bounding box for a spotlight target')
    const x = Math.min(...boxes.map((box) => box.x)) - pad
    const y = Math.min(...boxes.map((box) => box.y)) - pad
    const right = Math.max(...boxes.map((box) => box.x + box.width)) + pad
    const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + pad
    await sc('spot', x, y, right - x, bottom - y, ms, label ?? null)
  }

  return {
    sc,
    moveTo,
    click,
    scroll,
    spot,
    spotOff: () => sc('spotOff'),
    caption: (kicker, text, where) => sc('caption', kicker, text, where ?? null),
    hideCaption: () => sc('caption', '', '', null),
  }
}

export async function poll(what, fn, timeoutMs = 30_000, everyMs = 80) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${what}`)
    await sleep(everyMs)
  }
}

/** Init script: records everything any AudioContext sends to its speakers, on a wall-clock timeline. */
export function installAudioTap() {
  const state = { chunks: [], startWall: 0, recorder: null }
  window.__scAudio = state
  const connect = AudioNode.prototype.connect
  const taps = new Map()
  let mix = null
  let out = null
  const ensure = () => {
    if (mix) return
    mix = new AudioContext({ sampleRate: 48000 })
    out = mix.createMediaStreamDestination()
    // Keeps the recording's clock running through silence.
    const silence = mix.createConstantSource()
    silence.offset.value = 0
    connect.call(silence, out)
    silence.start()
    void mix.resume()
    state.recorder = new MediaRecorder(out.stream, {
      mimeType: 'audio/webm;codecs=opus',
      audioBitsPerSecond: 192000,
    })
    state.recorder.ondataavailable = (event) => state.chunks.push(event.data)
    state.recorder.start(500)
    state.startWall = Date.now() / 1000
  }
  AudioNode.prototype.connect = function patched(target, ...rest) {
    if (target instanceof AudioDestinationNode && this.context !== mix) {
      ensure()
      let tap = taps.get(this.context)
      if (!tap) {
        tap = this.context.createMediaStreamDestination()
        taps.set(this.context, tap)
        connect.call(mix.createMediaStreamSource(tap.stream), out)
      }
      connect.call(this, tap)
    }
    return connect.call(this, target, ...rest)
  }
  state.finish = () =>
    new Promise((resolve) => {
      if (!state.recorder) return resolve(null)
      state.recorder.onstop = async () => {
        const bytes = new Uint8Array(await new Blob(state.chunks).arrayBuffer())
        let binary = ''
        for (let i = 0; i < bytes.length; i += 0x8000)
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        resolve({ startWall: state.startWall, base64: btoa(binary) })
      }
      state.recorder.stop()
    })
}
