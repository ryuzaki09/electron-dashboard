import {plexApi} from '../../../src/api/plexApi'
import {findIntent, intents} from '../../../src/config/intents'
import {registerMusicControls, PlayStates} from '../../../src/context/audio'

jest.mock('../../../src/api/plexApi', () => ({
  plexApi: {searchMusic: jest.fn()}
}))

const searchMusicMock = plexApi.searchMusic as jest.Mock

function setupMusicControls(overrides: Record<string, any> = {}) {
  const controls = {
    pause: jest.fn(),
    resume: jest.fn(),
    next: jest.fn(),
    previous: jest.fn(),
    setShuffleList: jest.fn(),
    setVolume: jest.fn(),
    getVolume: jest.fn(() => 0.5),
    playState: jest.fn(() => PlayStates.stopped),
    ...overrides
  }

  registerMusicControls(controls as any)
  return controls
}

describe('voice intents', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    searchMusicMock.mockReset()
  })

  describe('findIntent', () => {
    it('finds the volume intent', () => {
      expect(findIntent('turn it up')).toEqual({
        intent: intents.adjustVolume,
        sentence: 'turn it {slot}'
      })
    })

    it('finds the skip song intent', () => {
      expect(findIntent('next song')).toEqual({
        intent: intents.skipSong,
        sentence: 'next song'
      })
    })

    it('finds the previous song intent', () => {
      expect(findIntent('go back')).toEqual({
        intent: intents.previousSong,
        sentence: 'go back'
      })
    })
  })

  describe('adjustVolume', () => {
    it('raises the volume when told to go up', () => {
      const controls = setupMusicControls({
        getVolume: jest.fn(() => 0.4)
      })

      intents.adjustVolume.triggerFn('turn it up', 'turn it {slot}')

      expect(controls.setVolume).toHaveBeenCalledWith(0.5)
    })

    it('ignores punctuation and accepts higher/louder synonyms', () => {
      const controls = setupMusicControls({
        getVolume: jest.fn(() => 0.2)
      })

      intents.adjustVolume.triggerFn('volume higher.', 'volume {slot}')

      const newVolume = (controls.setVolume as jest.Mock).mock.calls[0][0]
      expect(newVolume).toBeCloseTo(0.3)
    })

    it('lowers the volume when told to go down', () => {
      const controls = setupMusicControls({
        getVolume: jest.fn(() => 0.8)
      })

      intents.adjustVolume.triggerFn('turn it down', 'turn it {slot}')

      const newVolume = (controls.setVolume as jest.Mock).mock.calls[0][0]
      expect(newVolume).toBeCloseTo(0.7)
    })

    it('does not change the volume for unknown directions', () => {
      const controls = setupMusicControls()

      intents.adjustVolume.triggerFn('turn it sideways', 'turn it {slot}')

      expect(controls.setVolume).not.toHaveBeenCalled()
    })
  })

  describe('playback controls', () => {
    it('skips to the next song', () => {
      const controls = setupMusicControls()

      intents.skipSong.triggerFn('next song', 'next song')

      expect(controls.next).toHaveBeenCalled()
    })

    it('goes back to the previous song', () => {
      const controls = setupMusicControls()

      intents.previousSong.triggerFn('go back', 'go back')

      expect(controls.previous).toHaveBeenCalled()
    })

    it('pauses only when music is playing', () => {
      const controls = setupMusicControls({
        playState: jest.fn(() => PlayStates.playing)
      })

      intents.pauseMusic.triggerFn('pause', 'pause')

      expect(controls.pause).toHaveBeenCalled()
    })

    it('does not pause when music is already paused', () => {
      const controls = setupMusicControls({
        playState: jest.fn(() => PlayStates.paused)
      })

      intents.pauseMusic.triggerFn('pause', 'pause')

      expect(controls.pause).not.toHaveBeenCalled()
    })

    it('queues every track returned from the Plex search', async () => {
      const controls = setupMusicControls()
      const tracks = [
        {name: 'Song One', domain: 'http://plex', url: '/one.mp3'},
        {name: 'Song Two', domain: 'http://plex', url: '/two.mp3'}
      ]
      searchMusicMock.mockResolvedValue(tracks)

      intents.playMusicBy.triggerFn(
        'play music by queen',
        'play music by {slot}'
      )

      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(searchMusicMock).toHaveBeenCalledWith('queen')
      expect(controls.setShuffleList).toHaveBeenCalledWith(tracks)
    })
  })
})
