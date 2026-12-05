import React from 'react'
import {act, cleanup, renderHook} from '@testing-library/react'

import {
  getMusicControls,
  MusicProvider,
  PlayStates,
  useAudio
} from '../../../src/context/audio'

class MockAudio {
  src = ''
  volume = 1
  listeners: Record<string, Array<() => void>> = {}
  play = jest.fn().mockResolvedValue(undefined)
  pause = jest.fn()

  addEventListener = jest.fn((event: string, callback: () => void) => {
    this.listeners[event] = [...(this.listeners[event] || []), callback]
  })

  removeEventListener = jest.fn((event: string, callback: () => void) => {
    this.listeners[event] = (this.listeners[event] || []).filter(
      (listener) => listener !== callback
    )
  })

  emit(event: string) {
    ;(this.listeners[event] || []).forEach((listener) => listener())
  }
}

const originalAudio = global.Audio
let audioInstances: MockAudio[] = []

beforeEach(() => {
  audioInstances = []

  ;(global as any).Audio = class extends MockAudio {
    constructor() {
      super()
      audioInstances.push(this)
    }
  }
})

afterEach(() => {
  cleanup()
})

afterAll(() => {
  global.Audio = originalAudio
})

function renderProvider() {
  const {result} = renderHook(() => useAudio(), {
    wrapper: ({children}: {children: React.ReactNode}) => (
      <MusicProvider>{children}</MusicProvider>
    )
  })

  return {audio: audioInstances[0], controls: result.current}
}

describe('music volume controls', () => {
  it('mutes while ducked and restores the saved volume', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setVolume(0.5))
    expect(audio.volume).toBe(0.5)

    await act(async () => controls.duckVolume())
    expect(audio.volume).toBe(0)

    await act(async () => controls.restoreVolume())
    expect(audio.volume).toBe(0.5)
  })

  it('keeps volume changes made while ducked for the restore', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setVolume(0.5))
    await act(async () => controls.duckVolume())
    await act(async () => controls.setVolume(0.8))

    expect(audio.volume).toBe(0)

    await act(async () => controls.restoreVolume())
    expect(audio.volume).toBe(0.8)
  })

  it('does not overwrite the saved volume when ducked twice', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setVolume(0.4))
    await act(async () => controls.duckVolume())
    await act(async () => controls.setVolume(0.6))
    await act(async () => controls.duckVolume())
    await act(async () => controls.restoreVolume())

    expect(audio.volume).toBe(0.6)
  })

  it('clamps volume changes between 0 and 1', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setVolume(1.5))
    expect(audio.volume).toBe(1)

    await act(async () => controls.setVolume(-0.5))
    expect(audio.volume).toBe(0)
  })
})

describe('music playback controls', () => {
  const tracks = [
    {name: 'One', domain: 'http://plex', url: '/one.mp3'},
    {name: 'Two', domain: 'http://plex', url: '/two.mp3'},
    {name: 'Three', domain: 'http://plex', url: '/three.mp3'}
  ]

  it('starts a queue at the first track', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setShuffleList(tracks))

    expect(audio.src).toBe('http://plex/one.mp3')
    expect(getMusicControls().playState()).toBe(PlayStates.playing)
  })

  it('moves forward and backward through the queue', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setShuffleList(tracks))
    await act(async () => controls.next())
    expect(audio.src).toBe('http://plex/two.mp3')

    await act(async () => controls.previous())
    expect(audio.src).toBe('http://plex/one.mp3')
  })

  it('advances automatically when a track ends', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setShuffleList(tracks))
    await act(async () => audio.emit('ended'))

    expect(audio.src).toBe('http://plex/two.mp3')
  })

  it('stops after the last track ends', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setShuffleList(tracks))
    await act(async () => audio.emit('ended'))
    await act(async () => audio.emit('ended'))
    await act(async () => audio.emit('ended'))

    expect(audio.src).toBe('')
    expect(getMusicControls().playState()).toBe(PlayStates.stopped)
  })

  it('does not go past the first or last track', async () => {
    const {audio, controls} = renderProvider()

    await act(async () => controls.setShuffleList(tracks))
    await act(async () => controls.previous())
    expect(audio.src).toBe('http://plex/one.mp3')

    await act(async () => controls.next())
    await act(async () => controls.next())
    await act(async () => controls.next())
    expect(audio.src).toBe('http://plex/three.mp3')
  })
})
