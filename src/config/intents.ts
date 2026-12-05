import {useTimerStore} from '../store/timerStore'
import {mainStore} from '../store/mainStore'
import {
  timestampToUKdate,
  timestampToFriendlyDateString,
  timestampToDayOfWeek,
  formatCorrectDate
} from '../helpers/time'
import {homeAssistantApi} from '../api/homeAssistantApi'
import {plexApi} from '../api/plexApi'
import {getMusicControls, PlayStates} from '../context/audio'

interface IIntent {
  [key: string]: {
    sentences: string[]
    triggerFn: (transcription: string, sentence: string) => string | void
    responseFromTrigger: boolean
    tts: string
  }
}
const daysOfWeek = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday'
]

export const intents: IIntent = {
  getWeather: {
    sentences: [
      'what is the weather {slot}',
      'what is the weather on {slot}',
      'how is the weather on {slot}',
      'how is the weather {slot}',
      "what's the weather like on {slot}",
      "what's the weather like {slot}",
      "what's the weather {slot}",
      "what's the weather on {slot}"
    ],
    triggerFn: (transcription: string, sentence: string) => {
      const date = getSlotArgument(transcription, sentence)
      const weather = mainStore.getState().weather
      const formattedDate = formatCorrectDate(date.trim())
      const foundDay = daysOfWeek.find((d) => date.includes(d))

      const dailyData = weather.daily
      const foundDailyData = dailyData.find((d) => {
        return (
          timestampToUKdate(d.dt.timestamp) === formattedDate ||
          timestampToDayOfWeek(d.dt.timestamp).toLowerCase() ===
            formattedDate.toLowerCase() ||
          timestampToDayOfWeek(d.dt.timestamp).toLowerCase() === foundDay
        )
      })

      console.log('found daily data: ', foundDailyData)
      let responseDate = {date: ''}
      if (foundDailyData && daysOfWeek.includes(formattedDate.toLowerCase())) {
        responseDate = {
          date: timestampToFriendlyDateString(foundDailyData.dt.timestamp)
        }
      }

      console.log('response date: ', responseDate)

      if (foundDailyData) {
        return `${
          responseDate.date ? `The weather on ${responseDate.date}` : ``
        } has a high temperature of ${Math.round(
          foundDailyData.temp.max
        )} degrees celsius and a low of ${Math.round(
          foundDailyData.temp.min
        )} degrees celsius. ${
          formattedDate === 'today' ? foundDailyData.summary : ''
        }`
      }

      return 'There is no weather data.'
    },
    responseFromTrigger: true,
    tts: ''
  },
  onTimers: {
    sentences: ['set timer for {slot}', 'start timer for {slot}'],
    triggerFn: () => {
      useTimerStore.getState().createTimer('1', 10000)
      useTimerStore.getState().startTimer('1')
      console.log('triggered FN')
    },
    responseFromTrigger: false,
    tts: 'Timer started'
  },
  stopTimers: {
    sentences: [
      'stop timer',
      'cancel timer',
      'stop timer for {slot}',
      'cancel timer for {slot}'
    ],
    triggerFn: () => {},
    responseFromTrigger: false,
    tts: 'Timer has been stopped'
  },
  toggleHA: {
    sentences: ['turn on {slot}', 'turn off {slot}'],
    triggerFn: (transcription: string) => {
      // const device = getSlotArgument(transcription, sentence)
      homeAssistantApi
        .conversation(transcription)
        .then((res) => console.log('Action triggered'))
    },
    responseFromTrigger: false,
    tts: 'Completed'
  },
  resumeMusic: {
    sentences: ['resume', 'resume music'],
    triggerFn: () => {
      const {resume, playState} = getMusicControls()
      if (playState() === PlayStates.paused) {
        resume()
      }
    },
    responseFromTrigger: false,
    tts: ''
  },
  pauseMusic: {
    sentences: ['stop', 'pause', 'stop music'],
    triggerFn: () => {
      const {pause, playState} = getMusicControls()
      if (playState() === PlayStates.playing) {
        pause()
      }
    },
    responseFromTrigger: false,
    tts: ''
  },
  skipSong: {
    sentences: ['skip', 'skip song', 'skip track', 'next song', 'next track'],
    triggerFn: () => {
      getMusicControls().next()
    },
    responseFromTrigger: false,
    tts: ''
  },
  previousSong: {
    sentences: [
      'previous song',
      'previous track',
      'go back',
      'last song',
      'back a song'
    ],
    triggerFn: () => {
      getMusicControls().previous()
    },
    responseFromTrigger: false,
    tts: ''
  },
  playMusicBy: {
    sentences: ['play music by {slot}', 'play songs by {slot}', 'play {slot}'],
    triggerFn: (transcription: string, sentence: string) => {
      const keyword = getSlotArgument(transcription, sentence).trim()
      if (!keyword) return

      plexApi
        .searchMusic(keyword)
        .then((res: any[]) => {
          console.log('searched music: ', res)
          if (res.length > 0) {
            getMusicControls().setShuffleList(res)
          }
        })
        .catch((e) => {
          console.log('Cannot play searched music: ', e)
        })
    },
    responseFromTrigger: false,
    tts: ''
  },
  adjustVolume: {
    sentences: ['volume {slot}', 'turn it {slot}'],
    triggerFn: (transcription: string, sentence: string) => {
      const volumeLevel = getSlotArgument(transcription, sentence)
        .toLowerCase()
        .replace(/[^a-z\s]/g, '')
        .trim()
      if (!volumeLevel) return

      const volumeUp = /\b(up|higher|increase|louder|raise)\b/.test(volumeLevel)
      const volumeDown = /\b(down|lower|decrease|quieter|reduce)\b/.test(
        volumeLevel
      )
      if (!volumeUp && !volumeDown) return

      const {setVolume, getVolume} = getMusicControls()

      setVolume(getVolume() + (volumeUp ? 0.1 : -0.1))
    },
    responseFromTrigger: false,
    tts: ''
  }
}

function getSlotArgument(transcription: string, sentence: string) {
  const filteredSentence = sentence.replace('{slot}', '').trim()
  return transcription
    .toLowerCase()
    .replace(filteredSentence, '')
    .replace('?', '')
}

export function findIntent(speechText: string) {
  let sentenceWords: string[] = []
  console.log('Finding intent for: ', speechText)
  const allIntents = Object.keys(intents)
  let foundSentence = ''
  // allIntents.forEach((intent) => {
  const foundIntent = allIntents.find((intent) => {
    const sentence = intents[intent].sentences.find((sentence: string) => {
      sentenceWords = sentence
        .replace(`{slot}`, '')
        .trim()
        .split(' ')
      // console.log('Sentence words: ', sentenceWords)

      const match =
        speechText &&
        sentenceWords.every((word) => speechText.toLowerCase().includes(word))
      return match
    })
    // console.log('Sentence: ', sentence)

    if (sentence) {
      foundSentence = sentence
    }

    return sentence
  })

  if (!foundIntent) {
    console.log('No intent found')
    return false
  }

  return {
    intent: intents[foundIntent],
    sentence: foundSentence
  }
}
