import React from 'react'

import {MediaRecorderAPI} from '../lib/mediaRecorder'
import {config} from '../config'
import {ai} from '../lib/ai'
import {splitIntoSentences} from '../api/localAi'
import {findIntent} from '../config/intents'
import {openWakeWordSocket} from '../services/websocket'
import {mainStore} from '../store/mainStore'
import {useAudio} from '../context/audio'

async function playSpeech(text: string) {
  const pieces = splitIntoSentences(text)
  const queue: Blob[] = []
  let index = 0
  let fetching = false

  async function fetchNext() {
    if (fetching || index >= pieces.length) return
    fetching = true
    try {
      const blob = await ai.textToSpeech(pieces[index++])
      queue.push(blob)
    } catch (error) {
      console.log('TTS error: ', error)
    } finally {
      fetching = false
      fetchNext()
    }
  }

  await fetchNext()
  fetchNext()

  while (queue.length || fetching) {
    if (!queue.length) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      continue
    }

    const blob = queue.shift()
    if (!blob) continue

    const audioUrl = URL.createObjectURL(blob)
    const audio = new Audio(audioUrl)
    audio.muted = false
    await new Promise<void>((resolve) => {
      audio.onended = () => {
        URL.revokeObjectURL(audioUrl)
        resolve()
      }
      audio.play().catch((error) => {
        console.log('Audio playback error: ', error)
        URL.revokeObjectURL(audioUrl)
        resolve()
      })
    })
    fetchNext()
  }
}

export function useVoiceAssistant() {
  const [recorder] = React.useState(new MediaRecorderAPI())
  const {duckVolume, restoreVolume} = useAudio()
  const isProcessingRef = React.useRef(false)

  // const [isListening, setIsListening] = React.useState(false)
  const {
    voiceAssistantIsListening: isListening,
    setVoiceAssistantIsListening: setIsListening
  } = mainStore((state) => state)

  React.useEffect(() => {
    console.log('Wake-word configuration:', {
      enabled: config.useWakeWord,
      server: config.openWakeWordServer
    })
  }, [])

  React.useEffect(
    () => {
      if (config.useWakeWord && config.openWakeWordServer) {
        openWakeWordSocket.start({
          wakeWordDetectedFn: () => {
            if (
              mainStore.getState().voiceAssistantIsListening ||
              isProcessingRef.current
            ) {
              return
            }

            duckVolume()
            setIsListening(true)
          }
        })
      }
    },
    [duckVolume, setIsListening]
  )

  React.useEffect(
    () => {
      async function startRecord() {
        await recorder.start()

        const stream = recorder.stream
        if (!stream) return

        const {dataArray, bufferLength, analyser} = createAudioData(stream)

        let silenceTimer: NodeJS.Timeout | null = null
        let runCheckSilence: boolean = isListening

        function checkForSilence() {
          console.log('checking')
          if (!runCheckSilence) return

          analyser.getByteFrequencyData(dataArray)
          const avgVolume =
            dataArray.reduce((acc, val) => acc + val, 0) / bufferLength

          //adjust threshold
          if (avgVolume < 10) {
            if (!silenceTimer) {
              silenceTimer = setTimeout(async () => {
                console.log("It's silent")
                runCheckSilence = false

                stopRecording()
              }, 1300) // stop after 1.3 seconds of silence
            }
          } else {
            if (silenceTimer) {
              clearTimeout(silenceTimer)
              silenceTimer = null
            }
          }

          requestAnimationFrame(checkForSilence)
        }

        checkForSilence()
      }

      if (isListening) {
        startRecord()
      }
    },
    [isListening, recorder]
  )

  function createAudioData(stream: MediaStream) {
    const audioContext = new AudioContext()
    const source = audioContext.createMediaStreamSource(stream)
    const analyser = audioContext.createAnalyser()
    source.connect(analyser)
    analyser.fftSize = 512 // adjust for better noise sensitivity

    const bufferLength = analyser.frequencyBinCount

    return {
      dataArray: new Uint8Array(bufferLength),
      bufferLength,
      analyser
    }
  }

  function stopRecording() {
    const stopAll = async () => {
      const audioBlob = await recorder.stop()
      // console.log('AUDIO: ', audioBlob)
      await handleSpeechReponse(audioBlob as Blob)
    }
    stopAll()
  }

  async function handleSpeechReponse(audioBlob: Blob) {
    if (isProcessingRef.current) return

    const pipelineStarted = Date.now()
    isProcessingRef.current = true
    setIsListening(false)

    try {
      // send audio to AI to transcribe and get answer back from AI
      const transcription = await ai.speechToText(audioBlob)
      console.log('TRANSCRIPTION: ', transcription)
      // const aiResponse = await ai.chat(transcription)
      const foundIntent = findIntent(transcription)

      // Process custom intent trigger
      if (foundIntent) {
        console.log('foundIntent: ', foundIntent)

        const triggerResult = foundIntent.intent.triggerFn(
          transcription,
          foundIntent.sentence
        )

        const speechText = (triggerResult as string) || foundIntent.intent.tts
        if (speechText) {
          await playSpeech(speechText)
        }
        console.log(
          '[timing] voice pipeline (intent):',
          Date.now() - pipelineStarted,
          'ms'
        )
        return
      }

      // Send to LLM
      const aiResponse = await ai.chat(transcription)
      await playSpeech(aiResponse)
      console.log(
        '[timing] voice pipeline (chat):',
        Date.now() - pipelineStarted,
        'ms'
      )
    } catch (error) {
      console.log('Voice response error: ', error)
    } finally {
      isProcessingRef.current = false
      restoreVolume()
    }
  }

  return {
    isListening,
    stopRecording,
    setIsListening
  }
}
