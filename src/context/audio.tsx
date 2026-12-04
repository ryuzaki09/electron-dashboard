import React from 'react'

export enum PlayStates {
  playing = 'playing',
  paused = 'paused',
  stopped = 'stopped'
}

interface IAudioFile {
  name: string
  url: string
  path: string
  basePath: string
  domain: string
}

const MusicContext = React.createContext<any>(null)

export const useAudio = () => React.useContext(MusicContext)

interface IMusicControls {
  pause: () => void
  resume: () => void
  setShuffleList: (list: any[]) => void
  playState: () => PlayStates
}

let registeredMusicControls: IMusicControls = {
  pause: () => {},
  resume: () => {},
  setShuffleList: () => {},
  playState: () => PlayStates.stopped
}

export function registerMusicControls(controls: IMusicControls) {
  registeredMusicControls = controls
}

export function getMusicControls() {
  return registeredMusicControls
}

export function MusicProvider({children}: {children: React.ReactNode}) {
  const player = React.useRef(new Audio())
  const [playState, setPlayState] = React.useState<PlayStates>(
    PlayStates.stopped
  )
  const [playingTrack, setPlayingTrack] = React.useState<any>(null)
  const [shufflePlayList, setShufflePlayList] = React.useState<IAudioFile[]>([])
  const [shufflePlayIndex, setShufflePlayIndex] = React.useState(0)
  const shufflePlayListRef = React.useRef<IAudioFile[]>([])
  const shufflePlayIndexRef = React.useRef(0)
  const [playerVolume, setPlayerVolume] = React.useState(0.5)
  const playStateRef = React.useRef(playState)
  playStateRef.current = playState

  React.useEffect(
    () => {
      registerMusicControls({
        pause,
        resume,
        setShuffleList,
        playState: () => playStateRef.current
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  React.useEffect(
    () => {
      if (!player.current) return

      const audioPlayer = player.current

      function onEnd() {
        setPlayState(PlayStates.stopped)

        const list = shufflePlayListRef.current
        const index = shufflePlayIndexRef.current

        if (list.length === 0) return

        if (index < list.length - 1) {
          const nextIndex = index + 1
          setQueue(list, nextIndex)
          const file = list[nextIndex]
          setStreamUrl(`${file.domain}${file.url}`)
          setPlayingTrack(file)
          play()
        } else {
          setQueue([], 0)
          setPlayingTrack(null)
          stop()
        }
      }
      audioPlayer.addEventListener('ended', onEnd)

      return () => {
        audioPlayer.removeEventListener('ended', onEnd)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  function setStreamUrl(url: string) {
    player.current.src = encodeUrl(url)
  }

  function setQueue(list: IAudioFile[], index: number) {
    shufflePlayListRef.current = list
    shufflePlayIndexRef.current = index
    setShufflePlayList(list)
    setShufflePlayIndex(index)
  }

  function setShuffleList(list: any[]) {
    setQueue(list, 0)
    const file = list[0]
    if (!file) return

    stop()
    setStreamUrl(`${file.domain}${file.url}`)
    setPlayingTrack(file)
    play()
  }

  function resetPlaylist() {
    setQueue([], 0)
  }

  async function play() {
    if (!player.current.src) {
      return
    }

    try {
      await player.current.play()
      setPlayState(PlayStates.playing)
    } catch (error) {
      console.log('Audio play error: ', error)
      setPlayState(PlayStates.stopped)
    }
  }

  function previous() {
    const list = shufflePlayListRef.current
    const index = shufflePlayIndexRef.current

    if (list.length > 0 && index > 0) {
      const previousIndex = index - 1
      stop()
      setQueue(list, previousIndex)

      const file = list[previousIndex]
      setStreamUrl(`${file.domain}${file.url}`)
      setPlayingTrack(file)
      play()
    }
  }

  function next() {
    const list = shufflePlayListRef.current
    const index = shufflePlayIndexRef.current

    if (list.length > 0 && index < list.length - 1) {
      const nextIndex = index + 1
      stop()
      setQueue(list, nextIndex)

      const file = list[nextIndex]
      setStreamUrl(`${file.domain}${file.url}`)
      setPlayingTrack(file)
      play()
    }
  }

  function pause() {
    player.current.pause()
    setPlayState(PlayStates.paused)
  }

  function resume() {
    player.current.play()
    setPlayState(PlayStates.playing)
  }

  function stop() {
    player.current.pause()
    player.current.src = ''
    setPlayState(PlayStates.stopped)
  }

  function increaseVolume() {
    if (playerVolume < 1) {
      const newVolume = playerVolume + 0.1
      player.current.volume = newVolume
      setPlayerVolume(newVolume)
    }
  }

  function decreaseVolume() {
    if (playerVolume > 0) {
      const newVolume = playerVolume - 0.1
      player.current.volume = newVolume
      setPlayerVolume(newVolume)
    }
  }

  function setVolume(volume: number) {
    player.current.volume = volume
    setPlayerVolume(volume)
  }

  const isFirstTrack = shufflePlayList.length > 0 && !shufflePlayIndex
  const isLastTrack =
    shufflePlayList.length > 0 &&
    shufflePlayIndex === shufflePlayList.length - 1

  return (
    <MusicContext.Provider
      value={{
        resetPlaylist,
        setStreamUrl,
        setShuffleList,
        setPlayingTrack,
        play,
        pause,
        stop,
        resume,
        previous,
        next,
        increaseVolume,
        decreaseVolume,
        setVolume,
        playerVolume,
        playState,
        playingTrack,
        isFirstTrack,
        isLastTrack
      }}
    >
      {children}
    </MusicContext.Provider>
  )
}

function encodeUrl(url: string) {
  return encodeURI(url).replace(/#/g, '%23')
}
