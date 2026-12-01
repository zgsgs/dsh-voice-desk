// @vitest-environment jsdom
/**
 * Client component tests for the voice UI.
 *
 * MicButton owns the ASR engine, so
 * ./asr.ts is mocked and the host config fetch is stubbed — the assertions
 * cover the state indicators and the barge-in wiring, not the DSP.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import type { AsrState } from './asr.ts'

// --- ASR engine mock: lets tests drive state/segment/speech-start edges ---

interface EngineHandles {
  emitState(state: AsrState): void
  emitSegment(text: string): void
  emitSpeechStart(): void
  emitLevel(level: number): void
  emitPartial(text: string): void
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  cancel: ReturnType<typeof vi.fn>
}

const engineHandles: { current: EngineHandles | null } = { current: null }

vi.mock('./asr.ts', () => ({
  createAsrEngine: () => {
    let onState: (s: AsrState) => void = () => {}
    let onSegment: (t: string) => void = () => {}
    let onSpeechStart: () => void = () => {}
    let onLevel: (l: number) => void = () => {}
    let onPartial: (t: string) => void = () => {}
    // `state` mirrors the real engine: MicButton.toggle() branches on it.
    let state: AsrState = 'idle'
    const start = vi.fn(async () => { state = 'recording' })
    const stop = vi.fn(async () => { state = 'idle' })
    const cancel = vi.fn(async () => { state = 'idle' })
    engineHandles.current = {
      emitState: (s) => { state = s; onState(s) },
      emitSegment: (t) => onSegment(t),
      emitSpeechStart: () => onSpeechStart(),
      emitLevel: (l) => onLevel(l),
      emitPartial: (t) => onPartial(t),
      start,
      stop,
      cancel,
    }
    return {
      get state() { return state },
      start,
      stop,
      cancel,
      onState: (fn: (s: AsrState) => void) => { onState = fn },
      onSegment: (fn: (t: string) => void) => { onSegment = fn },
      onSpeechStart: (fn: () => void) => { onSpeechStart = fn },
      onLevel: (fn: (l: number) => void) => { onLevel = fn; return () => { onLevel = () => {} } },
      onPartial: (fn: (t: string) => void) => { onPartial = fn; return () => { onPartial = () => {} } },
      skip: vi.fn(),
    }
  },
}))

const {
  MicButton, ReplayButton, VoiceSettings, AI_INTEGRATION_PROMPT, __resetVoiceConfigCache,
  setShortcut, shortcutSettings, __resetShortcutCache,
  speechSettings, __resetSpeechCache,
} = await import('./client.tsx')
import { highlightSettings, __resetHighlightCache } from './highlight-settings.ts'

const hostConfig = {
  asr: { mode: 'toggle' as const, autoSend: false, hotkey: 'Control' },
  basePath: '/dsh-voice-api',
}

beforeEach(() => {
  engineHandles.current = null
  __resetShortcutCache()
  __resetHighlightCache()
  __resetSpeechCache()
  try { localStorage.clear() } catch { /* jsdom storage */ }
  // The config is cached per page load; reset it so each test's fetch stub
  // (and hotkey/basePath) takes effect.
  __resetVoiceConfigCache()
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => hostConfig,
  })))
})

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

describe('MicButton', () => {
  const noopBarge = { skipPlayback: vi.fn(), cancelTurn: vi.fn() }

  it('loads the host ASR config and starts idle', async () => {
    render(<MicButton {...noopBarge} />)
    expect(screen.getByText('mic')).toBeTruthy()
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    expect(fetch).toHaveBeenCalledWith('/dsh-voice-api/config')
  })

  it('reflects the engine state in the label', async () => {
    render(<MicButton {...noopBarge} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitState('recording'))
    expect(screen.getByText('listening…')).toBeTruthy()
    act(() => engineHandles.current!.emitState('transcribing'))
    expect(screen.getByText('transcribing…')).toBeTruthy()
    act(() => engineHandles.current!.emitState('loading-model'))
    expect(screen.getByText('loading model…')).toBeTruthy()
  })

  it('silences playback on the leading edge of speech (barge-in)', async () => {
    const skipPlayback = vi.fn()
    const cancelTurn = vi.fn()
    render(<MicButton skipPlayback={skipPlayback} cancelTurn={cancelTurn} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitSpeechStart())
    expect(skipPlayback).toHaveBeenCalledOnce()
    // no running turn -> the stop-button route must stay untouched
    expect(cancelTurn).not.toHaveBeenCalled()
  })

  it('also cancels the running turn when one is in flight', async () => {
    const skipPlayback = vi.fn()
    const cancelTurn = vi.fn()
    render(
      <MicButton
        skipPlayback={skipPlayback}
        cancelTurn={cancelTurn}
        useSession={(sel) => sel({ running: true })}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitSpeechStart())
    expect(skipPlayback).toHaveBeenCalledOnce()
    expect(cancelTurn).toHaveBeenCalledOnce()
  })

  it('stops the reply immediately when the mic is clicked while it is reading', async () => {
    const skipPlayback = vi.fn()
    let feed: ((s: { connected: boolean; playing: boolean; caption: string | null }) => void) | null = null
    render(
      <MicButton
        skipPlayback={skipPlayback}
        cancelTurn={vi.fn()}
        subscribeAudio={(fn) => {
          feed = fn
          return () => {}
        }}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => feed?.({ connected: true, playing: true, caption: '正在朗读' }))
    const mic = document.querySelector('[data-dshv="mic"]') as HTMLElement
    fireEvent.click(mic)
    await waitFor(() => expect(engineHandles.current!.start).toHaveBeenCalled())
    expect(skipPlayback).toHaveBeenCalledOnce()
  })

  it('shows an explicit stop-reading button while audio plays', async () => {
    const skipPlayback = vi.fn()
    let feed: ((s: { connected: boolean; playing: boolean; caption: string | null }) => void) | null = null
    render(
      <MicButton
        skipPlayback={skipPlayback}
        cancelTurn={vi.fn()}
        subscribeAudio={(fn) => {
          feed = fn
          return () => {}
        }}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    expect(document.querySelector('[data-dshv="stop-speech"]')).toBeNull()
    act(() => feed?.({ connected: true, playing: true, caption: '正在朗读' }))
    const stop = document.querySelector('[data-dshv="stop-speech"]') as HTMLElement
    expect(stop).toBeTruthy()
    fireEvent.click(stop)
    expect(skipPlayback).toHaveBeenCalledOnce()
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
  })

  it('appends transcripts to the composer draft', async () => {
    const setDraft = vi.fn()
    render(
      <MicButton
        {...noopBarge}
        inputActions={{ setDraft }}
        useInput={(sel) => sel({ draft: '已有内容' })}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitSegment('  新增语音  '))
    expect(setDraft).toHaveBeenCalledWith('已有内容 新增语音')
  })

  it('sets the draft verbatim when the composer is empty', async () => {
    const setDraft = vi.fn()
    render(<MicButton {...noopBarge} inputActions={{ setDraft }} useInput={(sel) => sel({ draft: '' })} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitSegment('第一句'))
    expect(setDraft).toHaveBeenCalledWith('第一句')
  })

  it('turns into a stop button while recording', async () => {
    render(<MicButton {...noopBarge} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    const mic = document.querySelector('[data-dshv="mic"]') as HTMLElement
    expect(mic.getAttribute('data-state')).toBe('idle')
    act(() => engineHandles.current!.emitState('recording'))
    expect(mic.getAttribute('data-state')).toBe('recording')
    expect(mic.getAttribute('aria-label')).toBe('停止听写')
    // the stop glyph is a filled square, not the mic outline
    expect(mic.querySelector('rect')).toBeTruthy()
  })

  it('paints interim transcripts into the composer', async () => {
    const setDraft = vi.fn()
    render(
      <MicButton
        {...noopBarge}
        inputActions={{ setDraft }}
        useInput={(sel) => sel({ draft: '前面的话' })}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitState('recording'))
    act(() => engineHandles.current!.emitPartial('正在说的'))
    expect(setDraft).toHaveBeenLastCalledWith('前面的话 正在说的')
    act(() => engineHandles.current!.emitPartial('正在说的后半句'))
    expect(setDraft).toHaveBeenLastCalledWith('前面的话 正在说的后半句')
    // the final transcript replaces the preview instead of doubling it
    act(() => engineHandles.current!.emitSegment('正在说的后半句。'))
    expect(setDraft).toHaveBeenLastCalledWith('前面的话 正在说的后半句。')
  })

  it('restores the composer when a recording is cancelled', async () => {
    const setDraft = vi.fn()
    render(
      <MicButton
        {...noopBarge}
        inputActions={{ setDraft }}
        useInput={(sel) => sel({ draft: '草稿' })}
      />,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitState('recording'))
    act(() => engineHandles.current!.emitPartial('半句'))
    expect(setDraft).toHaveBeenLastCalledWith('草稿 半句')
    act(() => engineHandles.current!.emitState('idle'))
    act(() => engineHandles.current!.emitSegment(''))
    expect(setDraft).toHaveBeenLastCalledWith('草稿')
  })

  it('ignores blank transcripts', async () => {
    const setDraft = vi.fn()
    render(<MicButton {...noopBarge} inputActions={{ setDraft }} useInput={(sel) => sel({ draft: '' })} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    act(() => engineHandles.current!.emitSegment('   '))
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('surfaces a host config failure on the button', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    render(<MicButton {...noopBarge} />)
    // short label on the button, full message in the toast/tooltip
    await waitFor(() => expect(screen.getByText('voice error')).toBeTruthy())
    expect(screen.getAllByText(/offline/).length).toBeGreaterThan(0)
  })

  it('offers a call-mode switch beside the mic', async () => {
    const { container } = render(<MicButton {...noopBarge} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    const call = container.querySelector('[data-dshv="call"]') as HTMLElement
    expect(call).toBeTruthy()
    expect(call.getAttribute('aria-pressed')).toBe('false')

    await act(async () => {
      fireEvent.click(call)
    })
    expect(call.getAttribute('aria-pressed')).toBe('true')
    expect(engineHandles.current!.start).toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(call)
    })
    expect(call.getAttribute('aria-pressed')).toBe('false')
  })
})

describe('MicButton press-to-talk', () => {
  const noopBarge = { skipPlayback: vi.fn(), cancelTurn: vi.fn() }

  /** Mount, wait for the engine, and hand back the mic button element. */
  async function mounted(extra: Record<string, unknown> = {}): Promise<HTMLElement> {
    const { container } = render(<MicButton {...noopBarge} {...extra} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    return container.querySelector('.dshv-mic') as HTMLElement
  }

  /** Press and hold past the 260ms threshold. */
  async function hold(btn: HTMLElement, clientY = 500): Promise<void> {
    fireEvent.pointerDown(btn, { pointerId: 1, clientY })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  }

  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => vi.useRealTimers())

  it('a short tap toggles dictation instead of arming press-to-talk', async () => {
    const btn = await mounted()
    fireEvent.pointerDown(btn, { pointerId: 1, clientY: 500 })
    await act(async () => { await vi.advanceTimersByTimeAsync(100) }) // < 260ms
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })
    fireEvent.click(btn)
    expect(screen.queryByText('松开发送 · 上滑取消')).toBeNull()
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
  })

  it('holding opens the waveform overlay and starts recording', async () => {
    const btn = await mounted()
    await hold(btn)
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
    expect(screen.getByText('松开发送 · 上滑取消')).toBeTruthy()
    expect(screen.getByText('松开发送')).toBeTruthy() // button label
  })

  it('renders one waveform bar per level tick, capped at the window size', async () => {
    const btn = await mounted()
    await hold(btn)
    act(() => {
      for (let i = 0; i < 40; i++) engineHandles.current!.emitLevel(0.5)
    })
    // the rolling window is fixed-width regardless of tick count
    expect(document.querySelectorAll('.dshv-ptt-bar').length).toBe(28)
  })

  it('releasing sends: stops the engine and submits the transcript', async () => {
    const submit = vi.fn()
    const setDraft = vi.fn()
    const btn = await mounted({
      inputActions: { setDraft, submit },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await hold(btn)
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })
    expect(engineHandles.current!.stop).toHaveBeenCalledOnce()
    expect(engineHandles.current!.cancel).not.toHaveBeenCalled()
    // transcript lands after the host round trip, then auto-submits
    act(() => engineHandles.current!.emitSegment('帮我写个快排'))
    expect(setDraft).toHaveBeenCalledWith('帮我写个快排')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(submit).toHaveBeenCalledOnce()
  })

  it('sliding up past the threshold arms cancel and discards on release', async () => {
    const submit = vi.fn()
    const setDraft = vi.fn()
    const btn = await mounted({
      inputActions: { setDraft, submit },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await hold(btn, 500)
    act(() => { fireEvent.pointerMove(btn, { pointerId: 1, clientY: 400 }) }) // -100px
    expect(screen.getByText('松开手指 取消发送')).toBeTruthy()
    expect(screen.getByText('松开取消')).toBeTruthy()
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 400 })
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
    expect(engineHandles.current!.stop).not.toHaveBeenCalled()
  })

  it('dragging back down disarms cancel', async () => {
    const btn = await mounted()
    await hold(btn, 500)
    act(() => { fireEvent.pointerMove(btn, { pointerId: 1, clientY: 400 }) })
    expect(screen.getByText('松开取消')).toBeTruthy()
    act(() => { fireEvent.pointerMove(btn, { pointerId: 1, clientY: 490 }) }) // back in range
    expect(screen.getByText('松开发送')).toBeTruthy()
  })

  it('a cancelled pointer (system gesture) discards the recording', async () => {
    const btn = await mounted()
    await hold(btn)
    fireEvent.pointerCancel(btn, { pointerId: 1 })
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
  })

  it('the trailing click after a hold does not restart dictation', async () => {
    const btn = await mounted()
    await hold(btn)
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })
    fireEvent.click(btn) // browsers emit this after pointerup
    expect(engineHandles.current!.start).toHaveBeenCalledOnce() // not twice
  })
})

describe('press-to-talk on the composer send key', () => {
  const noopBarge = { skipPlayback: vi.fn(), cancelTurn: vi.fn() }

  /**
   * Reproduce the composer layout: the plugin mounts into
   * `conversation.input.activity`, so its controls and the official send key
   * are siblings inside the same `.trailing` container.
   */
  async function composer(
    extra: Record<string, unknown> = {},
    sendDisabled = false,
  ): Promise<{ trailing: HTMLElement; send: HTMLButtonElement }> {
    const trailing = document.createElement('div')
    document.body.appendChild(trailing)
    const mount = document.createElement('div')
    trailing.appendChild(mount)
    const send = document.createElement('button')
    send.setAttribute('aria-label', '发送')
    send.disabled = sendDisabled
    // jsdom has no layout: stub the hit-test rect.
    send.getBoundingClientRect = () =>
      ({ left: 700, right: 730, top: 480, bottom: 510, width: 30, height: 30 }) as DOMRect
    trailing.appendChild(send)

    render(<MicButton {...noopBarge} {...extra} />, { container: mount })
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    return { trailing, send }
  }

  /** Press on the send key's rect and hold past the threshold. */
  async function holdSend(trailing: HTMLElement, clientY = 495): Promise<void> {
    fireEvent.pointerDown(trailing, { pointerId: 2, clientX: 715, clientY })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  }

  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('holding the send key opens the overlay and records', async () => {
    const { trailing } = await composer()
    await holdSend(trailing)
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
    expect(screen.getByText('松开发送 · 上滑取消')).toBeTruthy()
  })

  it('covers the send key with a mic glyph while held, red once armed', async () => {
    const { trailing } = await composer()
    expect(document.querySelector('.dshv-sendcover')).toBeNull()
    await holdSend(trailing)
    const cover = document.querySelector('.dshv-sendcover') as HTMLElement
    expect(cover).toBeTruthy()
    // positioned over the stubbed send-key box (700..730 x 480..510)
    expect(cover.style.left).toBe('700px')
    expect(cover.style.top).toBe('480px')
    expect(cover.className).not.toContain('cancel')
    act(() => { fireEvent.pointerMove(window, { pointerId: 2, clientY: 395 }) })
    expect((document.querySelector('.dshv-sendcover') as HTMLElement).className).toContain('cancel')
    fireEvent.pointerUp(window, { pointerId: 2, clientY: 395 })
    expect(document.querySelector('.dshv-sendcover')).toBeNull()
  })

  it('works while the send key is disabled (empty draft)', async () => {
    // A disabled button dispatches no pointer events, so the press is matched
    // geometrically on the container — the case press-to-talk exists for.
    const { trailing, send } = await composer({}, true)
    expect(send.disabled).toBe(true)
    await holdSend(trailing)
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
  })

  it('explains a denied mic instead of just closing the overlay', async () => {
    const { trailing } = await composer()
    engineHandles.current!.start.mockRejectedValueOnce(
      new DOMException('Permission denied', 'NotAllowedError'),
    )
    await holdSend(trailing)
    // the overlay is torn down, but the reason is spelled out in a toast
    await waitFor(() => expect(document.querySelector('.dshv-toast')).toBeTruthy())
    expect(document.querySelector('.dshv-toast')!.textContent).toContain('麦克风被拒绝')
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
  })

  it('ignores presses that miss the send key', async () => {
    const { trailing } = await composer()
    fireEvent.pointerDown(trailing, { pointerId: 2, clientX: 100, clientY: 495 })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
  })

  it('releasing stops the engine and submits the transcript', async () => {
    const submit = vi.fn()
    const setDraft = vi.fn()
    const { trailing } = await composer({
      inputActions: { setDraft, submit },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await holdSend(trailing)
    fireEvent.pointerUp(window, { pointerId: 2, clientY: 495 })
    expect(engineHandles.current!.stop).toHaveBeenCalledOnce()
    act(() => engineHandles.current!.emitSegment('念出来的内容'))
    expect(setDraft).toHaveBeenCalledWith('念出来的内容')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(submit).toHaveBeenCalledOnce()
  })

  it('sliding up cancels instead of sending', async () => {
    const { trailing } = await composer()
    await holdSend(trailing, 495)
    act(() => { fireEvent.pointerMove(window, { pointerId: 2, clientY: 395 }) })
    expect(screen.getByText('松开手指 取消发送')).toBeTruthy()
    fireEvent.pointerUp(window, { pointerId: 2, clientY: 395 })
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
    expect(engineHandles.current!.stop).not.toHaveBeenCalled()
  })

  it('suppresses the send key click that trails a hold', async () => {
    const onSend = vi.fn()
    const { trailing, send } = await composer()
    send.addEventListener('click', onSend)
    await holdSend(trailing)
    fireEvent.pointerUp(window, { pointerId: 2, clientY: 495 })
    fireEvent.click(send)
    expect(onSend).not.toHaveBeenCalled() // the hold must not also send
  })

  it('leaves a plain send click alone', async () => {
    const onSend = vi.fn()
    const { send } = await composer()
    send.addEventListener('click', onSend)
    fireEvent.click(send)
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('a keyboard release does not swallow the next send click', async () => {
    const onSend = vi.fn()
    const { send } = await composer()
    send.addEventListener('click', onSend)
    fireEvent.keyDown(window, { key: 'Control' })
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    fireEvent.keyUp(window, { key: 'Control' })
    // No pointerup followed this hold, so there is no trailing click to eat.
    fireEvent.click(send)
    expect(onSend).toHaveBeenCalledOnce()
  })
})

describe('live caption and release feedback', () => {
  const noopBarge = { skipPlayback: vi.fn(), cancelTurn: vi.fn() }

  async function mounted(extra: Record<string, unknown> = {}): Promise<HTMLElement> {
    const { container } = render(<MicButton {...noopBarge} {...extra} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    return container.querySelector('.dshv-mic') as HTMLElement
  }

  async function hold(btn: HTMLElement, clientY = 500): Promise<void> {
    fireEvent.pointerDown(btn, { pointerId: 1, clientY })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  }

  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => vi.useRealTimers())

  it('renders the interim transcript as it arrives', async () => {
    const btn = await mounted()
    await hold(btn)
    expect(document.querySelector('.dshv-ptt-live')).toBeNull()
    act(() => engineHandles.current!.emitPartial('帮我看一下这个'))
    const live = document.querySelector('.dshv-ptt-live') as HTMLElement
    expect(live.textContent).toContain('帮我看一下这个')
    expect(live.className).not.toContain('stale') // still capturing
    // the release affordance stays: the preview is not the transcript yet
    expect(screen.getByText('松开发送 · 上滑取消')).toBeTruthy()
  })

  it('drops the preview once cancel is armed', async () => {
    const btn = await mounted()
    await hold(btn, 500)
    act(() => engineHandles.current!.emitPartial('这段不要了'))
    expect(document.querySelector('.dshv-ptt-live')).toBeTruthy()
    act(() => { fireEvent.pointerMove(btn, { pointerId: 1, clientY: 400 }) })
    expect(document.querySelector('.dshv-ptt-live')).toBeNull()
  })

  it('holds the overlay with a spinner until the transcript lands', async () => {
    const setDraft = vi.fn()
    const btn = await mounted({
      inputActions: { setDraft, submit: vi.fn() },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await hold(btn)
    act(() => engineHandles.current!.emitPartial('半句'))
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })

    // released, host round trip outstanding
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeTruthy()
    expect(screen.getByText('识别中…')).toBeTruthy()
    expect(document.querySelector('.dshv-ptt-spinner')).toBeTruthy()
    expect(document.querySelector('.dshv-ptt-wave')!.className).toContain('frozen')
    // the preview is dimmed: it is not what will be sent
    expect((document.querySelector('.dshv-ptt-live') as HTMLElement).className).toContain('stale')

    act(() => engineHandles.current!.emitSegment('半句话说完了'))
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
    expect(setDraft).toHaveBeenCalledWith('半句话说完了')
  })

  it('closes immediately when the hold is cancelled', async () => {
    const btn = await mounted()
    await hold(btn, 500)
    act(() => { fireEvent.pointerMove(btn, { pointerId: 1, clientY: 400 }) })
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 400 })
    // a discarded capture has nothing to wait for
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
  })

  it('closes when the recognizer returns nothing at all', async () => {
    // An empty result never fires onSegment, so the only signal is the state
    // edge back to idle — without this the spinner would hang forever.
    const btn = await mounted()
    await hold(btn)
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })
    act(() => engineHandles.current!.emitState('transcribing'))
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeTruthy()
    act(() => engineHandles.current!.emitState('idle'))
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
    // Silence is not a send: tell the user instead of looking like a dropped hold.
    expect(document.querySelector('.dshv-toast[data-tone="info"]')!.textContent).toContain('未识别到任何语音')
  })

  it('does not send a punctuation-only result', async () => {
    const setDraft = vi.fn()
    const submit = vi.fn()
    const btn = await mounted({
      inputActions: { setDraft, submit },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await hold(btn)
    act(() => engineHandles.current!.emitPartial('。'))
    fireEvent.pointerUp(btn, { pointerId: 1, clientY: 500 })
    act(() => engineHandles.current!.emitSegment('。'))
    expect(setDraft).not.toHaveBeenCalledWith('。')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(submit).not.toHaveBeenCalled()
    expect(document.querySelector('.dshv-toast[data-tone="info"]')!.textContent).toContain('未识别到任何语音')
  })
})

describe('keyboard shortcuts', () => {
  const noopBarge = { skipPlayback: vi.fn(), cancelTurn: vi.fn() }

  /** Mount inside a real composer card and focus its editable surface. */
  async function mounted(extra: Record<string, unknown> = {}): Promise<HTMLElement> {
    const { container } = render(
      <div data-composer-card>
        <textarea data-testid="editor" />
        <MicButton {...noopBarge} {...extra} />
      </div>,
    )
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    ;(container.querySelector('[data-testid="editor"]') as HTMLTextAreaElement).focus()
    return container
  }

  async function holdSpace(ms = 350): Promise<void> {
    fireEvent.keyDown(window, { key: ' ' })
    await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  }

  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => vi.useRealTimers())

  it('records while Space is held and sends on release', async () => {
    const submit = vi.fn()
    const setDraft = vi.fn()
    await mounted({
      inputActions: { setDraft, submit },
      useInput: (sel: (s: unknown) => unknown) => sel({ draft: '' }),
    })
    await holdSpace()
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
    const hint = document.querySelector('.dshv-ptt-hint') as HTMLElement
    expect(hint.textContent).toContain('Space')
    expect(hint.textContent).toContain('Esc')
    fireEvent.keyUp(window, { key: ' ' })
    expect(engineHandles.current!.stop).toHaveBeenCalledOnce()
    act(() => engineHandles.current!.emitSegment('帮我写个快排'))
    expect(setDraft).toHaveBeenCalledWith('帮我写个快排')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(submit).toHaveBeenCalledOnce()
  })

  it('a quick Space tap types a space and never opens the recorder', async () => {
    const setDraft = vi.fn()
    await mounted({ inputActions: { setDraft } })
    fireEvent.keyDown(window, { key: ' ' })
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    fireEvent.keyUp(window, { key: ' ' })
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
    expect(setDraft).toHaveBeenCalledWith(' ')
  })

  it('Control starts and stops dictation, leaving the text for confirmation', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        asr: { mode: 'toggle', autoSend: true },
        basePath: '/dsh-voice-api',
      }),
    })))
    const submit = vi.fn()
    const setDraft = vi.fn()
    await mounted({ inputActions: { setDraft, submit } })
    fireEvent.keyDown(window, { key: 'Control' })
    await act(async () => { fireEvent.keyUp(window, { key: 'Control' }) })
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
    fireEvent.keyDown(window, { key: 'Control' })
    await act(async () => { fireEvent.keyUp(window, { key: 'Control' }) })
    expect(engineHandles.current!.stop).toHaveBeenCalledOnce()
    act(() => engineHandles.current!.emitSegment('先不发送'))
    expect(setDraft).toHaveBeenCalledWith('先不发送')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(submit).not.toHaveBeenCalled() // autoSend is suppressed on a toggle stop
  })

  it('Control stop with no speech shows the same hint and sends nothing', async () => {
    const submit = vi.fn()
    await mounted({ inputActions: { submit } })
    fireEvent.keyDown(window, { key: 'Control' })
    await act(async () => { fireEvent.keyUp(window, { key: 'Control' }) })
    fireEvent.keyDown(window, { key: 'Control' })
    await act(async () => { fireEvent.keyUp(window, { key: 'Control' }) })
    expect(engineHandles.current!.stop).toHaveBeenCalledOnce()
    expect(submit).not.toHaveBeenCalled()
    expect(document.querySelector('.dshv-toast[data-tone="info"]')!.textContent).toContain('未识别到任何语音')
  })

  it('Ctrl+C is a chord, not a dictation toggle', async () => {
    await mounted()
    fireEvent.keyDown(window, { key: 'Control' })
    fireEvent.keyDown(window, { key: 'c' })
    await act(async () => { fireEvent.keyUp(window, { key: 'c' }) })
    await act(async () => { fireEvent.keyUp(window, { key: 'Control' }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
  })

  it('a rebound hold key replaces Space immediately', async () => {
    expect(setShortcut('hold', 'F2')).toBe(true)
    await mounted()
    await holdSpace()
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
    fireEvent.keyUp(window, { key: ' ' })
    fireEvent.keyDown(window, { key: 'F2' })
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    expect(engineHandles.current!.start).toHaveBeenCalledOnce()
  })

  it('a key pressed mid-recording discards the capture', async () => {
    await mounted()
    await holdSpace()
    fireEvent.keyDown(window, { key: 'c' })
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
    expect(engineHandles.current!.stop).not.toHaveBeenCalled()
  })

  it('Escape discards the capture', async () => {
    await mounted()
    await holdSpace()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeNull()
  })

  it('losing focus mid-hold discards instead of leaving the mic open', async () => {
    await mounted()
    await holdSpace()
    fireEvent.blur(window)
    expect(engineHandles.current!.cancel).toHaveBeenCalledOnce()
  })

  it('a stray pointer release does not end a keyboard hold', async () => {
    await mounted()
    await holdSpace()
    fireEvent.pointerUp(window, { pointerId: 1, clientY: 500 })
    expect(engineHandles.current!.stop).not.toHaveBeenCalled()
    expect(engineHandles.current!.cancel).not.toHaveBeenCalled()
    expect(document.querySelector('.dshv-ptt-backdrop')).toBeTruthy()
  })

  it('leaves Space alone outside the composer', async () => {
    render(<MicButton {...noopBarge} />)
    await waitFor(() => expect(engineHandles.current).not.toBeNull())
    fireEvent.keyDown(window, { key: ' ' })
    await act(async () => { await vi.advanceTimersByTimeAsync(350) })
    expect(engineHandles.current!.start).not.toHaveBeenCalled()
  })
})

describe('ReplayButton', () => {
  it('reads the reply on click and reports the speaking state', () => {
    const speak = vi.fn()
    const subscribeReplay = vi.fn(() => () => {})
    render(
      <ReplayButton
        messageId="m-1"
        speak={speak}
        isSpeaking={() => true}
        subscribeReplay={subscribeReplay}
      />,
    )
    const button = screen.getByLabelText('停止朗读')
    expect(button.getAttribute('data-speaking')).toBe('true')
    fireEvent.click(button)
    expect(speak).toHaveBeenCalledWith('m-1')
  })

  it('shows the idle label when this reply is not playing', () => {
    render(
      <ReplayButton
        messageId="m-2"
        speak={vi.fn()}
        isSpeaking={() => false}
        subscribeReplay={() => () => {}}
      />,
    )
    expect(screen.getByLabelText('朗读这条回复').getAttribute('data-speaking')).toBeNull()
  })
})


describe('VoiceSettings', () => {
  it('keeps only voice-input settings and no summary controls', () => {
    render(<VoiceSettings />)
    expect(screen.getByText('快捷键')).toBeTruthy()
    expect(screen.queryByText('回复摘要')).toBeNull()
    expect(screen.queryByText('读摘要')).toBeNull()
    expect(screen.queryByText('读全文')).toBeNull()
  })

  it('rebinds the two composer shortcuts from the settings tab', () => {
    render(<VoiceSettings />)
    const edit = screen.getAllByText('修改')
    fireEvent.click(edit[0])
    fireEvent.keyDown(window, { key: 'F2' })
    expect(shortcutSettings().hold).toBe('F2')

    fireEvent.click(screen.getAllByText('修改')[1])
    fireEvent.keyDown(window, { key: 'Alt' })
    expect(shortcutSettings().toggle).toBe('Alt')
    expect(JSON.parse(localStorage.getItem('dsh-voice:shortcuts') ?? '{}')).toEqual({
      hold: 'F2', toggle: 'Alt',
    })
  })

  it('refuses to bind both gestures to the same key', () => {
    render(<VoiceSettings />)
    fireEvent.click(screen.getAllByText('修改')[1])
    fireEvent.keyDown(window, { key: ' ' })
    expect(shortcutSettings().toggle).toBe('Control')
    expect(screen.getByRole('alert').textContent).toContain('占用')
  })

  it('offers only the four bilingual voices, defaults to Xiaoxiao, and drops the old selectors', () => {
    render(<VoiceSettings />)
    const select = screen.getByLabelText('朗读音色') as HTMLSelectElement
    expect(select.value).toBe('zh-CN-XiaoxiaoNeural')
    const options = Array.from(select.options).map((o) => o.textContent ?? '')
    expect(options).toHaveLength(4)
    expect(options.join('|')).toContain('晓晓')
    expect(options.join('|')).toContain('晓伊')
    expect(options.join('|')).toContain('云希')
    expect(options.join('|')).toContain('云健')
    expect(options.join('|')).not.toContain('仅中文')
    expect(options.join('|')).not.toContain('仅英文')
    expect(options.join('|')).not.toContain('云扬')
    expect(options.join('|')).not.toContain('Aria')
    expect(options[0]).toContain('默认')
    expect(screen.getByRole('note').textContent).toContain('所有音色都支持中英混排')
    expect(screen.queryByLabelText('英文音色')).toBeNull()
    expect(screen.queryByLabelText('语音服务')).toBeNull()
    expect(screen.queryByText('跳过英文')).toBeNull()
  })

  it('switches the host-owned voice without writing it to localStorage', async () => {
    render(<VoiceSettings />)
    const select = screen.getByLabelText('朗读音色') as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'zh-CN-YunxiNeural' } })
    expect(speechSettings().voice).toBe('zh-CN-YunxiNeural')
    expect(localStorage.getItem('dsh-voice:speech')).toBeNull()
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/dsh-voice-api/settings', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ voice: 'zh-CN-YunxiNeural' }),
      }))
    })
  })

  it('shows the custom provider voice and keeps the Edge fallback separate', async () => {
    const customHost = {
      ...hostConfig,
      voice: 'zh-CN-XiaoyiNeural',
      tts: {
        provider: 'openai-compatible',
        model: 'fake-tts',
        voice: 'alloy',
        fallback: 'edge',
      },
    }
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => url.endsWith('/config')
        ? customHost
        : { ok: true, persisted: true, settings: { tts: { voice: 'echo' } } },
    }))
    vi.stubGlobal('fetch', fetchMock)
    render(<VoiceSettings />)

    const input = await screen.findByLabelText('自定义 TTS 服务音色') as HTMLInputElement
    expect(input.value).toBe('alloy')
    expect(screen.queryByLabelText('朗读音色')).toBeNull()
    const fallback = screen.getByLabelText('Edge 回退音色') as HTMLSelectElement
    expect(fallback.value).toBe('zh-CN-XiaoyiNeural')
    expect(screen.getByText(/当前服务 openai-compatible/)).toBeTruthy()

    fireEvent.change(input, { target: { value: ' echo ' } })
    fireEvent.click(screen.getByText('应用'))
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/dsh-voice-api/settings', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ ttsVoice: 'echo' }),
      }))
    })
    await waitFor(() => expect((screen.getByLabelText('自定义 TTS 服务音色') as HTMLInputElement).value).toBe('echo'))
    expect(screen.getByText('已应用')).toBeTruthy()
  })

  it('changes rate, volume and auto-read without writing a browser copy', () => {
    localStorage.setItem('dsh-voice:speech', JSON.stringify({
      voice: 'zh-CN-YunxiNeural',
      voiceEn: 'en-US-JennyNeural',
      voiceMode: 'auto',
      ttsProvider: 'openai-compatible',
      ttsBaseUrl: 'http://127.0.0.1:8123/v1',
    }))
    __resetSpeechCache()
    render(<VoiceSettings />)
    fireEvent.change(screen.getByLabelText('语速'), { target: { value: '1.15' } })
    fireEvent.change(screen.getByLabelText('音量'), { target: { value: '75' } })
    fireEvent.click(screen.getByText('手动播放'))

    expect(screen.getByText('1.15×')).toBeTruthy()
    expect(screen.getByText('75%')).toBeTruthy()
    expect(speechSettings()).toMatchObject({
      voice: 'zh-CN-XiaoxiaoNeural',
      rate: 1.15,
      volume: 75,
      autoRead: false,
    })
    // The stale blob is ignored and never rewritten; the host is the only
    // source of truth now.
    expect(JSON.parse(localStorage.getItem('dsh-voice:speech') ?? '{}')).toEqual({
      voice: 'zh-CN-YunxiNeural',
      voiceEn: 'en-US-JennyNeural',
      voiceMode: 'auto',
      ttsProvider: 'openai-compatible',
      ttsBaseUrl: 'http://127.0.0.1:8123/v1',
    })
  })

  it('只朗读原文，不再暴露内容来源切换', () => {
    render(<VoiceSettings />)
    expect(screen.queryByText('语音简报')).toBeNull()
    expect(screen.queryByText('朗读原文')).toBeNull()
    expect(screen.queryByText('内容来源')).toBeNull()
    expect(localStorage.getItem('dsh-voice:speech')).toBeNull()
  })

  it('switches between background marker and green text', () => {
    render(<VoiceSettings />)
    fireEvent.click(screen.getByText('绿字'))
    expect(highlightSettings().mode).toBe('text')
    expect(document.documentElement.dataset.dshvHighlightMode).toBe('text')
    expect(screen.getByLabelText('朗读高亮文字颜色')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('朗读高亮文字颜色'), { target: { value: '#7ee787' } })
    expect(highlightSettings().textColor).toBe('#7ee787')
    fireEvent.click(screen.getByText('背景'))
    expect(highlightSettings().mode).toBe('background')
    expect(highlightSettings().color).toBe('#ffd400')
    expect(highlightSettings().opacity).toBe(60)
  })

  it('changes the read-along color and opacity from the settings tab', () => {
    render(<VoiceSettings />)
    fireEvent.change(screen.getByLabelText('朗读高亮颜色'), { target: { value: '#4d6bfe' } })
    expect(highlightSettings().color).toBe('#4d6bfe')
    fireEvent.change(screen.getByLabelText('朗读高亮透明度'), { target: { value: '35' } })
    expect(highlightSettings().opacity).toBe(35)
    expect(screen.getByText('35%')).toBeTruthy()
  })

  it('lists registered plugins and toggles one source', async () => {
    const withSources = {
      ...hostConfig,
      sources: [{ id: 'dsh-course-desk', name: '课程台', version: '1.0.0', enabled: true }],
    }
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/settings') && init?.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ ok: true }) }
      }
      return { ok: true, status: 200, json: async () => withSources }
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<VoiceSettings />)
    await waitFor(() => expect(screen.getByText('课程台')).toBeTruthy())
    expect(screen.getByText('dsh-course-desk · v1.0.0')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: '关闭课程台朗读' }))
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/dsh-voice-api/settings', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ sources: { 'dsh-course-desk': false } }),
      }))
    })
    await waitFor(() => expect(screen.getByRole('switch', { name: '开启课程台朗读' }).getAttribute('aria-checked')).toBe('false'))
  })

  it('shows and copies the one-line AI integration prompt', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<VoiceSettings />)
    const prompt = screen.getByLabelText('外部插件接入提示') as HTMLTextAreaElement
    expect(prompt.value).toBe(AI_INTEGRATION_PROMPT)
    expect(prompt.value).toContain('docs/AI-INTEGRATION.md')
    fireEvent.click(screen.getByRole('button', { name: '复制接入提示' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(AI_INTEGRATION_PROMPT))
    await waitFor(() => expect(screen.getByRole('button', { name: '已复制' })).toBeTruthy())
  })
})
